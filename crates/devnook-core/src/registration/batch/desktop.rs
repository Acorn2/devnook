use super::*;
use std::sync::MutexGuard;

const EXPIRED: &str = "批量预览已失效，请让助手重新盘点。";
pub(crate) struct DesktopBatch {
    batch: Batch,
    preview: Value,
    ticket: Option<String>,
    started: bool,
    total: usize,
}

impl DesktopBatch {
    fn remaining(&self) -> u64 {
        BATCH_TTL.saturating_sub(self.batch.created.elapsed().as_secs())
    }
    fn progress(&self) -> Value {
        json!({"root":self.preview["root"],"sync":self.batch.directory.is_none(),"project_count":self.preview["summary"]["discovered"],"started":self.started,"total":self.total,
          "pending":self.batch.items.len(),"remaining":self.remaining()})
    }

    // The first user confirmation fixes the full set. Never accept a new selection on resume.
    fn select(&mut self, selected: &[usize]) -> Result<(), String> {
        if self.started {
            return if selected.is_empty() {
                Ok(())
            } else {
                Err("请重新打开批次核对进度。".into())
            };
        }
        let indices: HashSet<_> = selected.iter().copied().collect();
        if selected.is_empty()
            || indices.len() != selected.len()
            || self
                .batch
                .items
                .iter()
                .filter(|i| indices.contains(&i.index))
                .count()
                != selected.len()
        {
            return Err("请选择可登记的项目。".into());
        }
        self.batch.items.retain(|item| {
            if indices.contains(&item.index) {
                true
            } else {
                self.preview["results"][item.index]["status"] = json!("skipped");
                false
            }
        });
        self.total = indices.len();
        self.started = true;
        Ok(())
    }
}

impl Core {
    fn desktop_queue(&self) -> Result<MutexGuard<'_, HashMap<String, DesktopBatch>>, String> {
        let mut queue = self.desktop_batches.lock().map_err(|_| "批量预览锁异常")?;
        queue.retain(|_, b| b.remaining() > 0);
        Ok(queue)
    }

    pub(super) fn queue_desktop_batch(
        &self,
        mut batch: Batch,
        preview: &Value,
    ) -> Result<(), String> {
        let mut queue = self.desktop_queue()?;
        if queue.len() >= MAX_BATCHES {
            return Err("桌面批次已满，请先关闭已完成的批次。".into());
        }
        batch.created = Instant::now();
        let total = batch.items.len();
        queue.insert(
            Uuid::new_v4().to_string(),
            DesktopBatch {
                batch,
                preview: preview.clone(),
                ticket: None,
                started: false,
                total,
            },
        );
        Ok(())
    }

    pub(crate) fn registration_batch_list(&self) -> Result<Value, String> {
        let queue = self.desktop_queue()?;
        let mut batches: Vec<_> = queue.iter().collect();
        batches.sort_by_key(|(_, b)| std::cmp::Reverse(b.batch.created));
        Ok(Value::Array(
            batches
                .into_iter()
                .map(|(id, b)| {
                    let mut row = b.progress();
                    row["review_id"] = json!(id);
                    row
                })
                .collect(),
        ))
    }

    pub(crate) fn registration_batch_review(&self, id: &str) -> Result<Value, String> {
        let mut queue = self.desktop_queue()?;
        let b = queue.get_mut(id).ok_or(EXPIRED)?;
        let mut result = b.progress();
        if !b.batch.items.is_empty() {
            result["ticket"] = json!(b.ticket.get_or_insert_with(|| Uuid::new_v4().to_string()));
        }
        result["review_id"] = json!(id);
        result["preview"] = b.preview.clone();
        Ok(result)
    }

    pub(crate) fn registration_batch_step(
        &self,
        id: &str,
        ticket: &str,
        selected: &[usize],
    ) -> Result<Value, String> {
        // The IPC write gate covers the write and receipt. A lost response is
        // recoverable by reading the batch, never by resending an old ticket.
        let mut queue = self.desktop_queue()?;
        let b = queue.get_mut(id).ok_or(EXPIRED)?;
        if b.ticket.as_deref() != Some(ticket) {
            return Err("请重新打开批次核对进度。".into());
        }
        b.select(selected)?;
        let item = b.batch.items.pop_front().ok_or(EXPIRED)?;
        let index = item.index;
        b.ticket = None;
        let outcome = self.write_batch_item(&b.batch, item);
        let row = &mut b.preview["results"][index];
        row["status"] = outcome["status"].clone();
        if outcome["status"] != "complete" {
            row["error"] = outcome["error"].clone();
            row["completed"] = outcome["completed"].clone();
            row["remaining"] = outcome["remaining"].clone();
        }
        b.batch.created = Instant::now();
        let mut result = b.progress();
        result["row"] = b.preview["results"][index].clone();
        result["status"] = outcome["status"].clone();
        if !b.batch.items.is_empty() {
            b.ticket = Some(Uuid::new_v4().to_string());
            result["ticket"] = json!(b.ticket);
        }
        Ok(result)
    }

    pub(crate) fn registration_batch_dismiss(&self, id: &str) -> Result<Value, String> {
        self.desktop_queue()?.remove(id);
        Ok(json!({"dismissed":true}))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_ticket_expires_without_refreshing_on_read() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        let app = root.join("app");
        std::fs::create_dir(&app).unwrap();
        std::fs::write(app.join("package.json"), r#"{"scripts":{"dev":"vite"}}"#).unwrap();
        let core = Core::new(&root.join("test.sqlite")).unwrap();
        let input = json!({"root":root,"plans":[{"project":{"path":app}}]});
        let result = core.registration_batch_submit(input).unwrap();
        assert!(result.get("batch_id").is_none());
        let entries = core.registration_batch_list().unwrap();
        let id = entries[0]["review_id"].as_str().unwrap();
        let review = core.registration_batch_review(id).unwrap();
        let ticket = review["ticket"].as_str().unwrap();
        core.desktop_batches
            .lock()
            .unwrap()
            .get_mut(id)
            .unwrap()
            .batch
            .created -= std::time::Duration::from_secs(BATCH_TTL);
        assert!(core.registration_batch_step(id, ticket, &[0]).is_err());
        assert_eq!(core.registration_batch_list().unwrap(), json!([]));
        assert!(core.projects().unwrap().is_empty());
    }
}
