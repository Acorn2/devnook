use super::*;

const EXPIRED: &str = "预览已失效或已使用，请重新预览";

impl Core {
    // List handles are not CLI plan IDs or approval tickets.
    pub(crate) fn registration_inbox(&self) -> Result<Value, String> {
        let mut plans = self.registrations.lock().map_err(|_| "预览锁异常")?;
        let now = Instant::now();
        plans.retain(|_, p| now.duration_since(p.created).as_secs() < TTL);
        let mut items: Vec<_> = plans.values().collect();
        items.sort_by_key(|p| std::cmp::Reverse(p.created));
        let summaries:Vec<_>=items.into_iter().map(|p|json!({
            "review_id":p.review_id, "name":p.project["name"], "path":p.project["path"],
            "services":p.service_count, "remaining":TTL-now.duration_since(p.created).as_secs()
        })).collect();
        Ok(json!(summaries))
    }

    pub(crate) fn registration_review(&self, id: &str) -> Result<Value, String> {
        let mut plans = self.registrations.lock().map_err(|_| "预览锁异常")?;
        let pending = plans
            .values_mut()
            .find(|p| p.review_id == id)
            .ok_or(EXPIRED)?;
        if pending.created.elapsed().as_secs() >= TTL {
            return Err(EXPIRED.into());
        }
        let mut plan = self.prepare_registration(&pending.manifest, None)?;
        if plan.digest != pending.digest {
            return Err("配置已变化，请重新预览".into());
        }
        let remaining = TTL.saturating_sub(pending.created.elapsed().as_secs());
        if remaining == 0 {
            return Err(EXPIRED.into());
        }
        plan.preview["ticket"] = json!(pending
            .ticket
            .get_or_insert_with(|| Uuid::new_v4().to_string()));
        plan.preview["remaining"] = json!(remaining);
        plan.preview["review_id"] = json!(id);
        Ok(plan.preview)
    }

    pub(crate) fn registration_confirm(&self, id: &str, ticket: &str) -> Result<Value, String> {
        let plan_id = self
            .registrations
            .lock()
            .map_err(|_| "预览锁异常")?
            .iter()
            .find(|(_, p)| p.review_id == id && p.ticket.as_deref() == Some(ticket))
            .map(|(key, _)| key.clone())
            .ok_or(EXPIRED)?;
        // Recheck TTL, digest and all live constraints under the same IPC write gate as CLI apply.
        self.registration_apply(&plan_id)
    }
    pub(crate) fn registration_dismiss(&self, id: &str) -> Result<Value, String> {
        self.registrations
            .lock()
            .map_err(|_| "预览锁异常")?
            .retain(|_, p| p.review_id != id);
        Ok(json!({"dismissed":true}))
    }
}
