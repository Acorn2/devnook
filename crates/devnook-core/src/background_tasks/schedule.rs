use chrono::{DateTime, Datelike, Local, TimeZone, Timelike};
use plist::{Dictionary, Value};
use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub(super) enum Trigger {
    Calendar {
        expression: String,
        next: Option<i64>,
    },
    Interval {
        seconds: u64,
    },
    KeepAlive {
        conditional: bool,
    },
    Load,
    Reboot,
    Event,
    Other,
}

const RANGES: [(u32, u32); 5] = [(0, 59), (0, 23), (1, 31), (1, 12), (0, 7)];

fn number(field: usize, text: &str) -> Option<u32> {
    let month = [
        "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
    ];
    let weekday = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
    let n = text.parse().ok().or_else(|| match field {
        3 => month
            .iter()
            .position(|m| m.eq_ignore_ascii_case(text))
            .map(|i| i as u32 + 1),
        4 => weekday
            .iter()
            .position(|w| w.eq_ignore_ascii_case(text))
            .map(|i| i as u32),
        _ => None,
    })?;
    let (lo, hi) = RANGES[field];
    (lo..=hi).contains(&n).then_some(n)
}

fn field_mask(field: usize, text: &str) -> Option<u64> {
    let mut mask = 0;
    for part in text.split(',') {
        let (range, step) = match part.split_once('/') {
            Some((base, step)) => (base, step.parse::<u16>().ok().filter(|n| *n > 0)?),
            None => (part, 1),
        };
        let (start, end) = if range == "*" {
            RANGES[field]
        } else if let Some((a, b)) = range.split_once('-') {
            (number(field, a)?, number(field, b)?)
        } else {
            let n = number(field, range)?;
            (n, n)
        };
        if start > end {
            return None;
        }
        for i in (start..=end).step_by(step as usize) {
            mask |= 1u64 << i;
        }
    }
    if field == 4 && mask & (1 << 7) != 0 {
        mask |= 1;
    }
    Some(mask)
}

// Wall clock estimate only. Do not infer a last run, boot time or interval anchor.
fn calendar(fields: [&str; 5], now: DateTime<Local>, cron: bool) -> Option<Trigger> {
    let mut m = [0; 5];
    for (i, field) in fields.iter().enumerate() {
        m[i] = field_mask(i, field)?;
    }
    let matches = |i: usize, n: u32| m[i] & (1u64 << n) != 0;
    let unrestricted = |s: &str| if cron { s.starts_with('*') } else { s == "*" };
    let both = unrestricted(fields[2]) || unrestricted(fields[4]);
    let mut date = now.date_naive();
    let mut next = None;
    'dates: for delta in 0..=1461 {
        let day = matches(2, date.day());
        let weekday = matches(4, date.weekday().num_days_from_sunday());
        if matches(3, date.month()) && (if both { day && weekday } else { day || weekday }) {
            for hour in (if delta == 0 { now.hour() } else { 0 })..24 {
                if !matches(1, hour) {
                    continue;
                }
                let start = if delta == 0 && hour == now.hour() {
                    now.minute() + 1
                } else {
                    0
                };
                for minute in start..60 {
                    if !matches(0, minute) {
                        continue;
                    }
                    // Ambiguous or skipped local time: avoid suggesting a precise instant.
                    next = Local
                        .from_local_datetime(&date.and_hms_opt(hour, minute, 0)?)
                        .single()
                        .map(|d| d.timestamp_millis());
                    break 'dates;
                }
            }
        }
        date = date.succ_opt()?;
    }
    Some(Trigger::Calendar {
        expression: fields.join(" "),
        next,
    })
}

pub(super) fn cron_line(line: &str, now: DateTime<Local>) -> Option<(Trigger, &str)> {
    let mut rest = line.trim();
    let mut take = || {
        let (value, tail) = rest.split_once(char::is_whitespace)?;
        rest = tail.trim_start();
        Some(value)
    };
    let first = take()?;
    let fields = match first {
        "@reboot" => return Some((Trigger::Reboot, rest)),
        "@yearly" | "@annually" => ["0", "0", "1", "1", "*"],
        "@monthly" => ["0", "0", "1", "*", "*"],
        "@weekly" => ["0", "0", "*", "*", "0"],
        "@daily" | "@midnight" => ["0", "0", "*", "*", "*"],
        "@hourly" => ["0", "*", "*", "*", "*"],
        _ => [first, take()?, take()?, take()?, take()?],
    };
    if fields.iter().map(|s| s.len()).sum::<usize>() > 160 || rest.is_empty() {
        return None;
    }
    Some((calendar(fields, now, true)?, rest))
}

fn launch_calendar(value: &Value, now: DateTime<Local>) -> Option<Trigger> {
    let dict = value.as_dictionary()?;
    let mut fields = std::array::from_fn::<_, 5, _>(|_| "*".to_owned());
    for (i, key) in ["Minute", "Hour", "Day", "Month", "Weekday"]
        .iter()
        .enumerate()
    {
        if let Some(v) = dict.get(*key) {
            fields[i] = v.as_unsigned_integer()?.to_string();
        }
    }
    calendar(fields.each_ref().map(String::as_str), now, false)
}

pub(super) fn launch(dict: &Dictionary, now: DateTime<Local>) -> (Vec<Trigger>, bool) {
    let mut triggers = vec![];
    let mut invalid = false;
    if let Some(value) = dict.get("StartInterval") {
        match value.as_unsigned_integer().filter(|s| *s > 0) {
            Some(seconds) => triggers.push(Trigger::Interval { seconds }),
            None => invalid = true,
        }
    }
    if let Some(value) = dict.get("StartCalendarInterval") {
        let entries = value
            .as_array()
            .map(Vec::as_slice)
            .unwrap_or(std::slice::from_ref(value));
        if entries.is_empty() || entries.len() > 64 {
            invalid = true;
        } else {
            for entry in entries {
                match launch_calendar(entry, now) {
                    Some(c) => triggers.push(c),
                    None => invalid = true,
                }
            }
        }
    }
    if let Some(value) = dict.get("KeepAlive") {
        match value {
            Value::Boolean(true) => triggers.push(Trigger::KeepAlive { conditional: false }),
            Value::Dictionary(_) => triggers.push(Trigger::KeepAlive { conditional: true }),
            Value::Boolean(false) => (),
            _ => invalid = true,
        }
    }
    if dict.get("RunAtLoad").and_then(Value::as_boolean) == Some(true) {
        triggers.push(Trigger::Load);
    }
    if [
        "WatchPaths",
        "QueueDirectories",
        "StartOnMount",
        "Sockets",
        "MachServices",
        "LaunchEvents",
    ]
    .iter()
    .any(|k| dict.get(*k).is_some_and(|v| v.as_boolean() != Some(false)))
    {
        triggers.push(Trigger::Event);
    }
    if triggers.is_empty() {
        triggers.push(Trigger::Other);
    }
    (triggers, invalid)
}
