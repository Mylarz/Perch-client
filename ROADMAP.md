# Perch Client roadmap

Open work for the 1.0.5 development branch. Remove an item once its scope is complete. Keep unfinished verification here even when the code exists. See [HUD Studio](HUD-STUDIO.md) for controls and [README](README.md) for build instructions.

## Release checks

- [ ] On a clean Windows account, test the approved Microsoft application through Minecraft ownership checks, launch, token refresh, cancellation, account switching and credential migration.
- [ ] Test Java selection and provisioning on fresh and offline profiles. Cover interrupted downloads, corrupt caches, failed servers and recovery without losing existing files.
- [ ] Run the frontend, Rust and Fabric suites on the release commit. Review current dependency advisories, generated permissions, production WebView behavior, sensitive log output and custom directory handling on Windows.
- [ ] Verify manual JAR upgrades, dependency conflicts, disabled mods and version changes with real profiles. Check Hotwire absent, declined, approved and outdated. Keep it player-installed and unmodified.
- [ ] Build and launch all ten supported Fabric targets. Publish the tested version matrix with matching artifacts. Check capes, keybinds, custom fonts, F1, respawn, reconnect, dimension changes, GUI scale, saved layouts and optional Sodium support.
- [ ] Measure cold and warm starts, RAM, median and P99 frame times and 1% lows. Follow the [repeatable HUD test](HUD-STUDIO.md#performance-checks-for-release-builds) and include the Plus tab, both refresh modes and the editor itself.
- [ ] Review remaining third-party notices and distribution permissions. Supply verified publisher details, public contact and imprint before public release.
- [ ] Verify protected release permissions, hashes and artifact attestations against the exact installer. Test clean installation, upgrades, uninstall, rollback and the website's latest installer link.

## Launcher and distribution

- [ ] Resume partial downloads with integrity checks. Separate library and version resolution and handle legacy native classifiers before expanding older game support.
- [ ] Capture bounded, redacted startup diagnostics including stderr.
- [ ] Import metadata for existing unmanaged JARs without taking ownership of manual files.
- [ ] Add installer signing and a signed updater with rollback.
- [ ] Review overlapping pull requests. Decide on bootstrap ownership, custom game directory restrictions, other operating systems and cosmetics hosting.
- [ ] Compare the remaining NoRisk features against a version-specific module list.

## HUD backlog

Numbers refer to the original 265-entry research list. Gaps indicate implemented features, including features combined in one widget. Partial entries describe only the remaining scope. These are candidates, subject to server rules, available APIs, player consent and performance testing.

Prioritize saved waypoints, block breaking progress, the world day counter, server lag warnings, countdown and AFK timers, inventory changes and optional Hotwire status. Keep integrations opt-in. Use only Hotwire's public API after its own access prompt.

### Performance and system monitoring

- [ ] 8. GPU Usage
- [ ] 9. GPU Temperature
- [ ] 10. CPU Temperature
- [ ] 11. VRAM Usage
- [ ] 13. Laptop Battery
- [ ] 17. TPS Graph
- [ ] 18. Network Traffic
- [ ] 19. Server Lag Warning
- [ ] 20. Rendered Entity Count
- [ ] 21. Rendered Chunk Count
- [ ] 22. Hardware Information

### Combat

- [ ] 35. Ender pearl cooldown when the pearl is outside both hands
- [ ] 36. Item cooldowns for tracked items outside both hands
- [ ] 37. Totem Pop Counter
- [ ] 38. Damage Direction
- [ ] 39. Damage Received
- [ ] 40. Damage Dealt
- [ ] 41. Damage Per Second
- [ ] 42. Hit Accuracy
- [ ] 44. Average CPS
- [ ] 45. Maximum CPS
- [ ] 46. Hit Timing
- [ ] 47. Jump Reset Trainer
- [ ] 48. PvP Session Statistics
- [ ] 49. Kill Counter
- [ ] 50. Death Counter
- [ ] 51. Killstreak Counter
- [ ] 52. K/D Ratio
- [ ] 53. Armor Protection Percentage
- [ ] 56. Combat Timer
- [ ] 57. Bow Charge Indicator
- [ ] 58. Crossbow Status
- [ ] 59. TNT Countdown
- [ ] 61. Sprint Reset Indicator
- [ ] 62. Hit Confirmation Indicator

### Movement and input

- [ ] 69. Mousestrokes
- [ ] 70. Mouse Movement Trails
- [ ] 71. Full Keyboard Overlay
- [ ] 72. Custom Keystroke Layout
- [ ] 73. Mouse Scroll Indicator
- [ ] 74. Toggle sprint mode indicator
- [ ] 75. Toggle sneak mode indicator
- [ ] 76. Jump Counter
- [ ] 77. Distance Travelled
- [ ] 78. Maximum Movement Speed
- [ ] 79. Acceleration Graph
- [ ] 80. Elytra Flight Speed
- [ ] 81. Elytra Flight Angle
- [ ] 82. Elytra Altitude
- [ ] 83. Fall Distance
- [ ] 84. Horse Statistics
- [ ] 85. Boat Speed
- [ ] 86. Parkour timer with start and finish triggers
- [ ] 87. Input History

### World and navigation

- [ ] 98. Full waypoint system with multiple saved destinations, labels and imports
- [ ] 99. Minimap
- [ ] 100. World Map
- [ ] 101. Death Waypoints
- [ ] 102. Spawn Coordinates
- [ ] 105. Block Breaking Progress
- [ ] 106. Block Hardness
- [ ] 108. World Day Counter
- [ ] 109. Minecraft World Time
- [ ] 110. Moon Phase
- [ ] 111. Sunrise / Sunset Timer
- [ ] 113. Distance to World Border
- [ ] 115. Local Difficulty
- [ ] 116. Sliding Compass Bar
- [ ] 118. Blocks Travelled per Dimension
- [ ] 119. Slime Chunk Indicator

### Inventory and survival

- [ ] 143. Inventory Change Tracker
- [ ] 145. Item Pickup Notifications
- [ ] 146. Dropped Item Notifications
- [ ] 147. Equipment Enchantments
- [ ] 148. Held Item Enchantments
- [ ] 151. XP Gained per Hour
- [ ] 152. Exhaustion Display
- [ ] 153. Food Restoration Preview
- [ ] 156. Shulker Box Preview
- [ ] 157. Item Despawn Timer
- [ ] 158. Blocks Mined Counter
- [ ] 159. Blocks Placed Counter

### Multiplayer and servers

- [ ] 160. Server address with a privacy switch
- [ ] 163. Server Icon
- [ ] 164. Server Version
- [ ] 165. Server Brand
- [ ] 166. Connection Duration
- [ ] 167. Server Uptime
- [ ] 168. Friends Online
- [ ] 169. Party Members
- [ ] 170. Teammate Directions
- [ ] 171. Team Status
- [ ] 172. Voice Chat Indicator
- [ ] 173. Microphone Status
- [ ] 174. Speaking Players
- [ ] 175. Server Economy Balance
- [ ] 176. Server Resource Pack
- [ ] 177. Active Server Cooldowns
- [ ] 178. Disconnect Warning
- [ ] 179. Packet Loss Indicator
- [ ] 180. Server Performance Indicator

### Time and productivity

- [ ] 185. Countdown Timer
- [ ] 186. Multiple Timers
- [ ] 187. AFK Timer
- [ ] 188. Total Playtime
- [ ] 189. Daily Playtime
- [ ] 190. Weekly Playtime
- [ ] 191. Per-Server Playtime
- [ ] 192. Alarm Clock
- [ ] 193. Speedrun Timer
- [ ] 194. Speedrun Splits
- [ ] 195. Session Goals
- [ ] 196. Reminder Widget

### Media and integrations

- [ ] 198. Album Cover
- [ ] 199. Song Progress Bar
- [ ] 200. Playback Controls
- [ ] 201. Volume Display
- [ ] 202. Direct Spotify integration beyond the local media session
- [ ] 203. Discord status on the HUD
- [ ] 204. Discord Voice Channel
- [ ] 205. Discord Notifications
- [ ] 206. Twitch Viewer Count
- [ ] 207. Twitch Follower Count
- [ ] 208. YouTube Subscriber Count
- [ ] 209. TikTok Follower Count
- [ ] 210. Recording Indicator
- [ ] 211. Streaming Indicator
- [ ] 212. OBS Integration
- [ ] 213. Hotwire active mods on the HUD
- [ ] 214. Hotwire pending changes on the HUD
- [ ] 215. Hotwire active profile on the HUD

### Appearance and overlays

- [ ] 216. 3D Player Model / Paper Doll
- [ ] 217. Perch Watermark
- [ ] 218. Custom Text
- [ ] 219. Custom Image
- [ ] 220. Active Modules List
- [ ] 221. Animated module toggle notifications
- [ ] 222. Custom scoreboard styling beyond size and visibility
- [ ] 223. Custom Boss Bar
- [ ] 224. Custom Action Bar
- [ ] 225. Custom Hotbar
- [ ] 226. Custom Experience Bar
- [ ] 227. Custom Health Bar
- [ ] 228. Custom Hunger Bar
- [ ] 229. Custom Armor Bar
- [ ] 230. Custom Titles
- [ ] 231. Custom Subtitles
- [ ] 232. Custom Chat Overlay
- [ ] 233. Custom Tab List
- [ ] 234. Resource Pack Display
- [ ] 235. Shader Pack Display
- [ ] 236. Minecraft Version
- [ ] 237. Perch Version
- [ ] 238. Username Display
- [ ] 239. Player Head Display
- [ ] 240. Screenshot Preview
- [ ] 241. Dynamic HUD hiding by gameplay context
- [ ] 243. Custom F3 Information
- [ ] 244. Crosshair profiles with per-item switching
- [ ] 245. Dynamic Crosshair

### Minigames and Hypixel

- [ ] 246. BedWars Generator Timers
- [ ] 247. BedWars Match Statistics
- [ ] 248. BedWars Win Streak
- [ ] 249. BedWars Final Kills
- [ ] 250. BedWars Beds Destroyed
- [ ] 251. BedWars Game Timer
- [ ] 252. SkyWars Statistics
- [ ] 253. Hypixel Network Level
- [ ] 254. Hypixel Session Statistics
- [ ] 255. Hypixel Achievement Progress
- [ ] 256. SkyBlock Skill Progress
- [ ] 257. SkyBlock Dungeon Timer
- [ ] 258. SkyBlock Purse
- [ ] 259. SkyBlock Mana
- [ ] 260. SkyBlock Health
- [ ] 261. SkyBlock Defense
- [ ] 262. SkyBlock Pet Information
- [ ] 263. Duels Statistics
- [ ] 264. Match History
- [ ] 265. Match Win Rate
