use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Performance {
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
                "custom" | "maximum" | "competitive" | "balanced" | "quality"
            ) && matches!(self.target, 0 | 60 | 120 | 144 | 165 | 240),
            "Invalid performance settings"
        );
        let backend = match (version, self.backend.as_str()) {
            (_, "default") => None,
            ("26.2", "opengl") => Some("OPENGL"),
            ("26.2", "vulkan") => Some("VULKAN"),
            _ => anyhow::bail!("Unsupported graphics backend for this Minecraft version"),
        };
        if let Some(api) = backend {
            game.extend(["--graphicsBackend".into(), api.into()]);
        }
        jvm.extend([
            format!("-Dperch.target={}", self.target),
            format!("-Dperch.preset={}", self.preset),
            format!("-Dperch.backend={}", self.backend),
        ]);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restricts_graphics_api_and_tuning_to_known_arguments() {
        let mut settings = Performance {
            preset: "balanced".into(),
            target: 144,
            backend: "vulkan".into(),
        };
        let (mut jvm, mut game) = (vec![], vec![]);
        assert!(settings.apply("26.1", &mut jvm, &mut game).is_err());
        assert!(jvm.is_empty() && game.is_empty());
        settings.apply("26.2", &mut jvm, &mut game).unwrap();
        assert_eq!(game, ["--graphicsBackend", "VULKAN"]);
        assert!(jvm.contains(&"-Dperch.target=144".into()));
        settings.preset = "unknown".into();
        assert!(settings.apply("26.2", &mut jvm, &mut game).is_err());
    }
}
