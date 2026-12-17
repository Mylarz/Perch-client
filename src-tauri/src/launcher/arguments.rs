use super::*;
use regex::Regex;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::process::Command as StdCommand;
use std::sync::OnceLock;

impl GameLauncher {
    pub(super) fn library_applies(lib: &Library) -> bool {
        match &lib.rules {
            Some(rules) => Self::rules_allow(rules, &HashMap::new()),
            None => true,
        }
    }

    fn rules_allow(rules: &[LibraryRule], features: &HashMap<String, bool>) -> bool {
        let mut allowed = false;
        for rule in rules {
            if !Self::rule_matches(rule, features) {
                continue;
            }
            match rule.action.as_str() {
                "allow" => allowed = true,
                "disallow" => allowed = false,
                _ => {}
            }
        }
        allowed
    }

    fn rule_matches(rule: &LibraryRule, features: &HashMap<String, bool>) -> bool {
        if let Some(os) = &rule.os {
            if os
                .name
                .as_deref()
                .is_some_and(|name| name != current_os_name())
            {
                return false;
            }
            if let Some(pattern) = &os.arch {
                if !regex_matches(pattern, current_os_arch()) {
                    return false;
                }
            }
            if let Some(pattern) = &os.version {
                let Some(version) = current_os_version() else {
                    return false;
                };
                if !regex_matches(pattern, &version) {
                    return false;
                }
            }
        }

        if let Some(required_features) = &rule.features {
            for (name, required_value) in required_features {
                if features.get(name).copied().unwrap_or(false) != *required_value {
                    return false;
                }
            }
        }

        true
    }

    #[allow(clippy::too_many_arguments)]
    pub(super) fn build_argument_replacements(
        profile: &VersionProfile,
        account: &crate::auth::AuthAccount,
        game_dir: &Path,
        assets_dir: &Path,
        natives_dir: &Path,
        asset_index_name: &str,
        libraries_dir: &Path,
        classpath: &str,
        classpath_separator: &str,
    ) -> HashMap<&'static str, String> {
        let game_assets = assets_dir.join("virtual").join("legacy");
        [
            (concat!("$", "{auth_player_name}"), account.username.clone()),
            (concat!("$", "{version_name}"), profile.id.clone()),
            (
                concat!("$", "{game_directory}"),
                game_dir.to_string_lossy().to_string(),
            ),
            (
                concat!("$", "{assets_root}"),
                assets_dir.to_string_lossy().to_string(),
            ),
            (
                concat!("$", "{assets_index_name}"),
                asset_index_name.to_string(),
            ),
            (
                concat!("$", "{game_assets}"),
                game_assets.to_string_lossy().to_string(),
            ),
            (concat!("$", "{auth_uuid}"), account.uuid.clone()),
            (
                concat!("$", "{auth_access_token}"),
                account.access_token.clone(),
            ),
            (concat!("$", "{auth_session}"), account.access_token.clone()),
            (concat!("$", "{auth_xuid}"), account.xuid.clone()),
            (concat!("$", "{user_type}"), "msa".to_string()),
            (concat!("$", "{user_properties}"), "{}".to_string()),
            (concat!("$", "{clientid}"), account.client_id.clone()),
            (
                concat!("$", "{version_type}"),
                profile
                    .version_type
                    .clone()
                    .unwrap_or_else(|| "release".to_string()),
            ),
            (
                concat!("$", "{natives_directory}"),
                natives_dir.to_string_lossy().to_string(),
            ),
            (
                concat!("$", "{library_directory}"),
                libraries_dir.to_string_lossy().to_string(),
            ),
            (concat!("$", "{classpath}"), classpath.to_string()),
            (
                concat!("$", "{classpath_separator}"),
                classpath_separator.to_string(),
            ),
            (concat!("$", "{launcher_name}"), "Perch Client".to_string()),
            (
                concat!("$", "{launcher_version}"),
                env!("CARGO_PKG_VERSION").to_string(),
            ),
            (concat!("$", "{resolution_width}"), "854".to_string()),
            (concat!("$", "{resolution_height}"), "480".to_string()),
            (concat!("$", "{quickPlayPath}"), String::new()),
            (concat!("$", "{quickPlaySingleplayer}"), String::new()),
            (concat!("$", "{quickPlayMultiplayer}"), String::new()),
            (concat!("$", "{quickPlayRealms}"), String::new()),
        ]
        .into_iter()
        .collect()
    }

    pub(super) fn build_jvm_args(
        profile: &VersionProfile,
        memory_mb: u32,
        extra_args: &Option<String>,
        replacements: &HashMap<&'static str, String>,
        features: &HashMap<String, bool>,
    ) -> Result<Vec<String>> {
        let mut args = Self::heap_args(memory_mb);
        if let Some(arguments) = &profile.arguments {
            if let Some(jvm) = &arguments.jvm {
                args.extend(Self::resolve_argument_values(jvm, replacements, features)?);
            }
        }

        if let Some(extra) = extra_args {
            args.extend(parse_quoted_args(extra)?);
        }

        Ok(args)
    }

    pub(super) fn build_game_args(
        profile: &VersionProfile,
        replacements: &HashMap<&'static str, String>,
        features: &HashMap<String, bool>,
    ) -> Result<Vec<String>> {
        if let Some(arguments) = &profile.arguments {
            if let Some(game) = &arguments.game {
                return Self::resolve_argument_values(game, replacements, features);
            }
        }

        if let Some(mc_args) = &profile.minecraft_arguments {
            return Ok(parse_quoted_args(mc_args)?
                .iter()
                .map(|arg| Self::replace_vars(arg, replacements))
                .collect());
        }

        Ok(Vec::new())
    }

    fn resolve_argument_values(
        arguments: &[serde_json::Value],
        replacements: &HashMap<&'static str, String>,
        features: &HashMap<String, bool>,
    ) -> Result<Vec<String>> {
        let mut resolved = Vec::new();

        for argument in arguments {
            match argument {
                serde_json::Value::String(value) => {
                    resolved.push(Self::replace_vars(value, replacements));
                }
                serde_json::Value::Object(object) => {
                    let allowed = if let Some(rules_value) = object.get("rules") {
                        let rules: Vec<LibraryRule> = serde_json::from_value(rules_value.clone())?;
                        Self::rules_allow(&rules, features)
                    } else {
                        true
                    };
                    if !allowed {
                        continue;
                    }

                    let value = object
                        .get("value")
                        .ok_or_else(|| anyhow!("Mojang argument object is missing value"))?;
                    match value {
                        serde_json::Value::String(value) => {
                            resolved.push(Self::replace_vars(value, replacements));
                        }
                        serde_json::Value::Array(values) => {
                            for value in values {
                                let value = value.as_str().ok_or_else(|| {
                                    anyhow!("Mojang argument value must be a string")
                                })?;
                                resolved.push(Self::replace_vars(value, replacements));
                            }
                        }
                        _ => bail!("Unsupported Mojang argument value type"),
                    }
                }
                _ => bail!("Unsupported Mojang argument entry type"),
            }
        }

        Ok(resolved)
    }

    fn replace_vars(s: &str, vars: &HashMap<&'static str, String>) -> String {
        let mut result = s.to_string();
        for (k, v) in vars {
            result = result.replace(k, v);
        }
        result
    }
}

fn current_os_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    }
}

fn current_os_arch() -> &'static str {
    std::env::consts::ARCH
}

fn current_os_version() -> Option<String> {
    static VERSION: OnceLock<Option<String>> = OnceLock::new();
    VERSION
        .get_or_init(|| {
            #[cfg(target_os = "windows")]
            let output = StdCommand::new("cmd")
                .creation_flags(0x0800_0000)
                .args(["/D", "/C", "ver"])
                .output()
                .ok();
            #[cfg(target_os = "macos")]
            let output = StdCommand::new("sw_vers")
                .arg("-productVersion")
                .output()
                .ok();
            #[cfg(target_os = "linux")]
            let output = StdCommand::new("uname").arg("-r").output().ok();

            output
                .filter(|result| result.status.success())
                .and_then(|result| String::from_utf8(result.stdout).ok())
                .map(|value| value.trim().to_string())
                .filter(|value| !value.is_empty())
        })
        .clone()
}

fn regex_matches(pattern: &str, value: &str) -> bool {
    Regex::new(pattern)
        .map(|regex| regex.is_match(value))
        .unwrap_or(false)
}

fn parse_quoted_args(input: &str) -> Result<Vec<String>> {
    let mut args = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut started = false;
    let mut chars = input.chars().peekable();

    while let Some(ch) = chars.next() {
        match ch {
            '\\' => {
                match chars.peek().copied() {
                    Some(next)
                        if next == '"' || next == '\'' || next == '\\' || next.is_whitespace() =>
                    {
                        current.push(chars.next().unwrap());
                    }
                    _ => current.push('\\'),
                }
                started = true;
            }
            '"' | '\'' => {
                if quote == Some(ch) {
                    quote = None;
                } else if quote.is_none() {
                    quote = Some(ch);
                } else {
                    current.push(ch);
                }
                started = true;
            }
            whitespace if whitespace.is_whitespace() && quote.is_none() => {
                if started {
                    args.push(std::mem::take(&mut current));
                    started = false;
                }
            }
            _ => {
                current.push(ch);
                started = true;
            }
        }
    }

    if quote.is_some() {
        bail!("Unterminated quote in JVM or Minecraft arguments");
    }
    if started {
        args.push(current);
    }
    Ok(args)
}

#[cfg(test)]
mod mojang_argument_tests {
    use super::*;

    #[test]
    fn parses_quoted_arguments_with_spaces_and_windows_paths() {
        let parsed =
            parse_quoted_args(r#"--gameDir "C:\Program Files\Perch Client" -Dlabel='two words'"#)
                .unwrap();
        assert_eq!(
            parsed,
            vec![
                "--gameDir",
                r#"C:\Program Files\Perch Client"#,
                "-Dlabel=two words"
            ]
        );
    }

    #[test]
    fn rejects_unterminated_argument_quotes() {
        assert!(parse_quoted_args(r#"--gameDir "unfinished"#).is_err());
    }

    #[test]
    fn mojang_rules_use_last_matching_action() {
        let rules = vec![
            LibraryRule {
                action: "allow".to_string(),
                os: None,
                features: None,
            },
            LibraryRule {
                action: "disallow".to_string(),
                os: None,
                features: None,
            },
        ];
        assert!(!GameLauncher::rules_allow(&rules, &HashMap::new()));
    }

    #[test]
    fn feature_rules_match_the_requested_feature_state() {
        let mut required = HashMap::new();
        required.insert("has_custom_resolution".to_string(), true);
        let rule = LibraryRule {
            action: "allow".to_string(),
            os: None,
            features: Some(required),
        };

        assert!(!GameLauncher::rule_matches(&rule, &HashMap::new()));
        let mut enabled = HashMap::new();
        enabled.insert("has_custom_resolution".to_string(), true);
        assert!(GameLauncher::rule_matches(&rule, &enabled));
    }

    #[test]
    fn argument_values_apply_rules_and_placeholder_replacements() {
        let args = vec![
            serde_json::json!("--username"),
            serde_json::json!({
                "rules": [{"action": "allow"}],
                "value": [concat!("$", "{auth_player_name}"), "--demo"]
            }),
            serde_json::json!({
                "rules": [{"action": "disallow"}],
                "value": "--never"
            }),
        ];
        let replacements = [(concat!("$", "{auth_player_name}"), "Player One".to_string())]
            .into_iter()
            .collect::<HashMap<_, _>>();
        let resolved =
            GameLauncher::resolve_argument_values(&args, &replacements, &HashMap::new()).unwrap();
        assert_eq!(resolved, vec!["--username", "Player One", "--demo"]);
    }
}
