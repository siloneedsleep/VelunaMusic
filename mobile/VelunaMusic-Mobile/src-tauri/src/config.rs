use std::path::PathBuf;

use base64::Engine;

use crate::models::{AppConfig, AvatarMode};

pub struct ConfigStore {
    config: AppConfig,
    data_dir: Option<PathBuf>,
}

impl ConfigStore {
    pub fn new_memory() -> Self {
        Self {
            config: AppConfig::default(),
            data_dir: None,
        }
    }

    pub fn attach_dir(&mut self, dir: PathBuf) {
        let _ = std::fs::create_dir_all(&dir);
        let file = dir.join("config.json");
        if let Ok(raw) = std::fs::read_to_string(&file) {
            if let Ok(parsed) = serde_json::from_str::<AppConfig>(&raw) {
                self.config = parsed;
            }
        }
        self.data_dir = Some(dir);
    }

    pub fn get(&self) -> AppConfig {
        self.config.clone()
    }

    pub fn save(&mut self, mut next: AppConfig) -> Result<AppConfig, String> {
        if next.language.trim().is_empty() {
            next.language = "vi-VN".to_string();
        }
        self.config = next.clone();
        self.persist()?;
        Ok(next)
    }

    pub fn set_avatar(
        &mut self,
        mode: AvatarMode,
        base64_png: Option<String>,
    ) -> Result<AppConfig, String> {
        match mode {
            AvatarMode::Veluna => {
                self.config.avatar_mode = AvatarMode::Veluna;
                self.config.custom_avatar_data_url = None;
                if let Some(dir) = &self.data_dir {
                    let _ = std::fs::remove_file(dir.join("custom_avatar.png"));
                }
            }
            AvatarMode::Custom => {
                let encoded = base64_png
                    .filter(|s| !s.trim().is_empty())
                    .ok_or_else(|| "Thieu du lieu anh dai dien.".to_string())?;
                let bytes = base64::engine::general_purpose::STANDARD
                    .decode(encoded.trim())
                    .map_err(|_| "Du lieu anh khong hop le.".to_string())?;
                if let Some(dir) = &self.data_dir {
                    let _ = std::fs::create_dir_all(dir);
                    std::fs::write(dir.join("custom_avatar.png"), &bytes)
                        .map_err(|e| format!("Khong luu duoc anh: {e}"))?;
                }
                self.config.avatar_mode = AvatarMode::Custom;
                self.config.custom_avatar_data_url =
                    Some(format!("data:image/png;base64,{}", encoded.trim()));
            }
        }
        self.persist()?;
        Ok(self.config.clone())
    }

    fn persist(&self) -> Result<(), String> {
        let Some(dir) = &self.data_dir else {
            return Ok(());
        };
        let path = dir.join("config.json");
        let payload =
            serde_json::to_string_pretty(&self.config).map_err(|e| e.to_string())?;
        std::fs::write(path, payload).map_err(|e| e.to_string())
    }
}
