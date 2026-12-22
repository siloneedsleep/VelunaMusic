//! Windows Startup / Autostart helper shared across desktop editions.

use std::path::PathBuf;

pub const FLAG: &str = "--autostart";

pub fn supported() -> bool {
    cfg!(windows)
}

pub fn set_enabled(on: bool, registry_name: &str) -> anyhow::Result<()> {
    let exe = std::env::current_exe()?;
    imp::set(on, &exe, registry_name)
}

pub fn is_enabled(registry_name: &str) -> bool {
    imp::is_set(registry_name)
}

#[cfg(windows)]
mod imp {
    use std::os::windows::ffi::OsStrExt;
    use std::path::Path;

    use windows::Win32::Foundation::ERROR_FILE_NOT_FOUND;
    use windows::Win32::System::Registry::{
        HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ, RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW,
    };
    use windows::core::{HSTRING, PCWSTR};

    const KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

    pub fn set(on: bool, exe: &Path, name: &str) -> anyhow::Result<()> {
        let key = HSTRING::from(KEY);
        let value = HSTRING::from(name);
        if !on {
            let res = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, &key, &value) };
            if res.is_err() && res != ERROR_FILE_NOT_FOUND {
                res.ok()?;
            }
            return Ok(());
        }
        let mut cmd = std::ffi::OsString::from("\"");
        cmd.push(exe);
        cmd.push(format!("\" {}", super::FLAG));
        let data: Vec<u16> = cmd.encode_wide().chain(Some(0)).collect();
        unsafe {
            RegSetKeyValueW(
                HKEY_CURRENT_USER,
                &key,
                PCWSTR(value.as_ptr()),
                REG_SZ.0,
                Some(data.as_ptr().cast()),
                (data.len() * 2) as u32,
            )
        }
        .ok()?;
        Ok(())
    }

    pub fn is_set(name: &str) -> bool {
        let key = HSTRING::from(KEY);
        let value = HSTRING::from(name);
        let mut size: u32 = 0;
        let res = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                &key,
                &value,
                RRF_RT_REG_SZ,
                None,
                None,
                Some(&mut size),
            )
        };
        res.is_ok() && size > 0
    }
}

#[cfg(not(windows))]
mod imp {
    use std::path::Path;

    pub fn set(_on: bool, _exe: &Path, _name: &str) -> anyhow::Result<()> {
        Ok(())
    }

    pub fn is_set(_name: &str) -> bool {
        false
    }
}

pub fn launched_at_login() -> bool {
    std::env::args_os().skip(1).any(|a| a == FLAG)
}

#[allow(dead_code)]
pub fn current_exe_path() -> Option<PathBuf> {
    std::env::current_exe().ok()
}
