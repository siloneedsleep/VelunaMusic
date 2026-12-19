pub struct SupabaseSyncClient {
    enabled: bool,
}

impl SupabaseSyncClient {
    pub fn new() -> Self {
        Self { enabled: false }
    }

    pub fn set_enabled(&mut self, enabled: bool) {
        self.enabled = enabled;
    }

    pub fn is_enabled(&self) -> bool {
        cfg!(feature = "supabase-sync") && self.enabled
    }

    pub async fn push_handoff_offer(&self, _track_id: &str, _position_ms: u64) -> Result<(), String> {
        if !self.is_enabled() {
            return Ok(());
        }
        Err("Supabase Realtime hand-off chua duoc cau hinh khoa truy cap.".to_string())
    }
}
