use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Performance {
    #[serde(default)]
    jfr: bool,
    #[serde(default)]
    battery: bool,
    #[serde(default)]
    distance: bool,
    preset: String,
    target: u16,
    backend: String,
}

impl Performance {
    pub(super) fn apply(
        &self,
        version: &str,
        jvm: &mut Vec<String>,
        game: &mut Vec<String>,
    ) -> anyhow::Result<()> {
        anyhow::ensure!(
            matches!(
                self.preset.as_str(),
                "custom"
                    | "maximum"
                    | "competitive"
                    | "balanced"
                    | "quality"
                    | "survival"
                    | "exploration"
                    | "megabase"
                    | "creative"
                    | "shaders"
                    | "laptop"
                    | "low-end"
            ) && matches!(self.target, 0 | 60 | 120 | 144 | 165 | 240),
            "Invalid performance settings"
        );
        let backend = match (version, self.backend.as_str()) {
            (_, "default") => None,
            ("26.2" | "26.3" | "26.4" | "26.4.1", "opengl") => Some("OPENGL"),
            ("26.2" | "26.3" | "26.4" | "26.4.1", "vulkan") => Some("VULKAN"),
            _ => anyhow::bail!("Unsupported graphics backend for this Minecraft version"),
        };
        if let Some(api) = backend {
            game.extend(["--graphicsBackend".into(), api.into()]);
        }
        if self.battery && low_battery() {
            jvm.push("-Dperch.battery=true".into());
        }
        if self.distance && self.target > 0 {
            jvm.push("-Dperch.distance=true".into());
        }
        if self.jfr {
            jvm.push("-Dperch.jfr=true".into());
        }
        jvm.extend([
            format!("-Dperch.target={}", self.target),
            format!("-Dperch.preset={}", self.preset),
            format!("-Dperch.backend={}", self.backend),
        ]);
        Ok(())
    }
}

#[cfg(windows)]
fn low_battery() -> bool {
    use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    // SAFETY: this API writes one fixed-size power status value.
    let mut status = SYSTEM_POWER_STATUS::default();
    unsafe {
        GetSystemPowerStatus(&mut status) != 0
            && status.ACLineStatus == 0
            && status.BatteryLifePercent <= 25
    }
}
#[cfg(not(windows))]
fn low_battery() -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restricts_graphics_api_and_tuning_to_known_arguments() {
        let mut settings = Performance {
            jfr: true,
            battery: false,
            distance: true,
            preset: "balanced".into(),
            target: 144,
            backend: "vulkan".into(),
        };
        let (mut jvm, mut game) = (vec![], vec![]);
        assert!(settings.apply("26.1", &mut jvm, &mut game).is_err());
        assert!(jvm.is_empty() && game.is_empty());
        settings.apply("26.2", &mut jvm, &mut game).unwrap();
        assert!(jvm.contains(&"-Dperch.jfr=true".into()));
        assert!(jvm.contains(&"-Dperch.distance=true".into()));
        assert_eq!(game, ["--graphicsBackend", "VULKAN"]);
        assert!(jvm.contains(&"-Dperch.target=144".into()));
        settings.preset = "unknown".into();
        assert!(settings.apply("26.2", &mut jvm, &mut game).is_err());
    }
}
