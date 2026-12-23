# Sky item foundation (v0.58.0 development)

## Height and drifting fog

New fog items use the height profile. Existing projects retain the uniform
profile unless changed explicitly. In the fog item's 「3D霧」 settings,
「霧の基準高度 Y」 sets the height below which density stays full, and
「高度による減衰距離」 controls the exponential falloff above it. Increase
「空間の濃淡」 for patches and adjust their size and X/Z drift speed. Drift
is evaluated from clip time and source offset, including when seeking or
exporting. Integrated Sky exposes the corresponding fog controls as well.

For a park scene, try a base height near the ground, a height scale of 650,
variation 60%, variation size 550 and X drift 12. Adjust fog distance and
intensity for the scene's scale. Coordinates use the unified world's upward Y.

Example JSON

```json
[{"addLights":[{"start":0,"length":5,"layer":0,"light":{"lightType":"fog","props":{"fogMode":"volume","fogProfile":"height","fogDistance":1100,"intensity":450,"fogBaseHeight":0,"fogHeightScale":650,"fogVariation":60,"fogVariationScale":550,"fogDriftX":12}}}]}]
```

The shared WebGL surface pass samples density along each camera ray; a
lower-resolution background pass applies the same field to the sky. Preview and
Chromium fixed-frame exports use the same evaluation. Sky lighting can tint
the fog and provide a directional forward-scattering approximation. Up to eight
global media are retained separately; additional media are combined into a
uniform layer. The surface integration uses eight samples per medium.

Enable 「全シーン光源を霧に散乱」 on a height fog item to scatter scene lights.
New fog items enable this option; saved projects retain their previous behavior.
Point, spot, directional, area, fluorescent, ambient and mirror-ball lights
are evaluated in scene space. Embedded GLB point, spot and directional lights
are included. The strongest eight samples are retained per frame, so a
fluorescent tube may occupy five slots. Mirror-ball scattering uses up to
32 of its projected dots. Ambient light is isotropic. Existing point-light
「霧への散乱強度 %」 remains available with the new option off.

「霧に遮蔽物の影を反映」 tests rays against opaque static GLB geometry.
The shadow budget is 256 triangles per frame. Models above 128 triangles are
clustered to a smaller mesh. Unsupported deformation, meshes over 12,000
triangles, or failed simplification use fitted bounding boxes. Transparent,
animated, text and planar geometry do not have accurate shadow silhouettes.
The scene-light pass covers global height fog; bounded local fog, portal
transmitted lights and indirect lighting retain their existing paths.
Preview and Chromium fixed-frame export share the scattering calculations.
FFmpeg-only export rejects light items. Real GPU performance and complex
scenes require device testing.

Light inspector positions use Y-up, including light keyframes. X/Z rotations
are reflected with Y. Stored project values retain the legacy convention for
compatibility. JSON commands can request the inspector convention with
`coordinateSystem: "y-up"` for addLights and set.light. Commands without
this flag retain legacy coordinates.

Complex planar effects, some legacy camera modes and screen-container
combinations retain their existing renderer limitations. Light items require
the Chromium renderer for PC export; the FFmpeg-only path rejects them.

## Integrated sky

Add a Sky item and choose 「統合環境」 to edit the atmosphere, sun, moon,
stars and global fog in one clip. Each component has its own enable switch
and settings. The default enables the atmosphere and sun; the remaining
components can be enabled in their respective sections. The clip's enabled
switch controls the whole sky. Existing individual Sky and fog clips remain
available and retain their behavior.

The composite uses the existing sky and fog renderers in preview and fixed-frame
export. Local fog and weather particles remain separate clips. For example:

    [{"addSkies":[{"start":0,"length":5,"layer":0,"sky":{"skyType":"environment","props":{"envSunEnabled":true,"envMoonEnabled":true,"envFogEnabled":true,"envFogIntensity":80,"envStarsEnabled":true}}}]}]

Component properties can be edited and keyframed through the light property
schema, for example `envFogIntensity`, `envSunRotationX` and
`envMoonEnabled`. Real catalog stars require the existing HYG catalog;
select procedural stars for a self-contained alternative.

Sky is a separate editor category for Sun, Moon, Stars and global Fog. The underlying persisted representation intentionally remains a light clip, with existing directionalMode, ambientMode or fog settings. This retains .tkie files, legacy addLights and /light commands, keyframes, copy/paste, rendering and exports. Local 3D fog and particle mist are now classified as Sky as well; their stored particle payloads remain unchanged.

Add Sky on the desktop timeline or mobile Add menu; the picker lists celestial, weather, nature and cosmic items. The inspector changes between Sun/Moon, Stars and Fog. Normal lights no longer expose sky visual groups unless a legacy mode track exists. Existing light clips using the sky modes automatically display as Sky without rewriting the file.

JSON example:

```json
[{"addSkies":[{"name":"太陽","start":0,"length":5,"layer":1,"sky":{"skyType":"sun","props":{"rotationX":90}}},{"name":"星空","start":0,"length":5,"layer":2,"sky":{"skyType":"stars","props":{"starDensity":180}}}]}]
```

Use `skyType` = `sun`, `moon`, `stars`, `fog`. Optional `props` and `keys` follow the underlying light schema; legacy mode keys still work. No new rendering algorithms or executable release in this phase.

## Environmental migration

`addSkies` also accepts `localFog` (existing particle fog), `mist`, `rain`, `snow`, `lightning`, `leaves`, `petals`, `fireflies`, `dust`, and `blackHole`. These remain particle clips under the hood. The regular effect picker hides moved types, except lightning which is shared. Existing lightning clips display as Sky; the original lightning effect is unchanged, not a new physical weather simulation. Smoke, flame, decorative stars, sparkle, light pillars and other effects remain in Effects. Existing attached effects and legacy addParticles JSON remain compatible. Particle properties are passed as sky.props; use the existing particle animation workflow rather than sky.keys.

## Atmosphere / blue sky

`skyType: "atmosphere"` uses a compatible ambient light clip with an opt-in sky background and default 30% ambient illumination. The approximate Rayleigh-inspired sky uses a camera-oriented infinite horizon, configurable zenith/horizon/ground colors, haze, opacity, and optional glow toward the active Sun. Camera translation is canceled. The atmosphere renders before stars and celestial disks via the existing preview and export path; only one atmosphere is rendered at a time (largest layer index takes precedence). The low-resolution color field is cached and bilinearly upscaled; stars and disks still render at their existing resolution. This is a stylized approximation, not a full atmospheric scattering model or automatic day/night simulation. No clouds yet.

Example: `[{"addSkies":[{"start":0,"length":5,"layer":0,"sky":{"skyType":"atmosphere","props":{"skyHaze":45,"skySunGlow":70}}}]}]`

## Sky Time

`skyType: "time"` is a global controller for already-present Sun, Moon, Stars and Atmosphere items. Initial time is minutes from midnight (0–1439; default 720/12:00). Playback rate is simulated seconds per timeline second (0–86400x; default 1x, 0 freezes). It reuses the numeric inspector slider and the existing media speed preset values, with faster day-cycle presets added. The time slider always spans the entire day. No timer, interval, per-frame accumulating state, or media playback changes: time is computed from timeline seconds plus source offset, so seeking, splitting and export evaluate the same value. The highest-layer enabled clock wins globally; it never enters the lighting pipeline. The clock applies a stylized equatorial day/night cycle to existing Sky visuals and their light intensity; no objects are automatically spawned. Outside the clock duration the original manual settings resume. Initial time and rate are static per clip; changing them is a normal undoable edit, not a speed keyframe. Clouds remain future work.

## Real-size Sun–Earth–Moon prototype

Sky `system` renders all three bodies as analytic 3D spheres in Earth-centred metre coordinates. NASA/JPL mean radii and distances: Sun 695700000 m, Earth 6371000 m, Moon 1737400 m, AU 149597870700 m, lunar distance 384400000 m. Circular annual orbit and mean synodic lunar phase with fixed inclined plane, not calendar ephemerides. Sky Time provides unwrapped seconds; without it local clip time is used. Observer presets anchor the camera outside a body or 10 km above Earth aimed toward Moon/Sun; camera offsets are metres within this subsystem only. Camera-relative double-precision ray/sphere intersection and depth test; surface-normal direct light, inverse square falloff, optional hard centre-ray mutual shadows. A derived Earth-centred parallel directional light illuminates ordinary scene objects. The highest active system replaces simple Sun/Moon visuals and lights while retaining stars and atmosphere. Shared preview/export, bounded 800px raster. Plain diagnostic surface colors, no geographical textures, axial rotation, penumbra, exact ephemerides, arbitrary scene-object celestial shadows, or shared WebGL depth yet. References: https://ssd.jpl.nasa.gov/astro_par.html ; https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html ; https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html .

## Directional dawn and dusk

Atmosphere has animatable skyTwilight (0–100%, default 85), skyDawnColor (#ffb483), skyDuskColor (#ff773c), and skyAntisolarColor (#a38ac4). Solar elevation drives a smooth twilight window from -18 to +18 degrees; the horizontal direction determines warm solar-side and cool opposite-side bands. Sky Time supplies a direction even after the simple Sun stops emitting light; without it, the manual Sun orientation is used. The simple Sun disk and its directional scene light are tinted by the same altitude. Existing colors are preserved in project storage; all adjustments are evaluated per frame. The effect reuses the cached atmosphere raster and preview/export path. It is a stylized scattering approximation, not spectral radiative transfer or an Earth-local atmosphere for the physical-scale system. Physical-scale sphere lighting remains unchanged; cloud illumination is not implemented yet.

## Sky reset and clock-only preview fix

Reset preserves Sky subtype and restores the subtype's creation defaults (not ordinary light defaults). A lone enabled Sky Time clip supplies a render-only atmosphere if no explicit atmosphere or visible physical system is active. It changes with seeking, preview and export, does not create timeline clips or illuminate objects. An explicit atmosphere, even when disabled, takes precedence; physical systems keep their space view. Native 2D projects also draw the sky background; YMMP remains unchanged.

## Clear-sky correction

An active Sky Time now supplies a 1.5-degree visual-only Sun if no explicit Sun or visible physical system exists. The disk follows the actual clock direction and camera FOV, so at noon a horizontal camera cannot see the overhead Sun. It is not an extra scene light, has no volume, and is not a persisted clip. Explicit Sun settings still take precedence. A narrower horizon gradient and weaker, more localized solar halo improve clarity while retaining adjustable twilight and haze. The below-horizon background is still a stylized color, not terrain. Existing simple and physical celestial systems remain available.

## Visible celestial defaults and night sky

New/reset simple Sun and Moon are placed 15/10 degrees above the default horizon, with different azimuths, so both are inside the default camera view. Existing explicitly saved rotations are not modified. Active Sky Time controls direction and daylight/night visibility as before, and adds a render-only Moon and star field when missing, respecting explicit items (including disabled ones) and physical-scale systems. The automatic Moon uses the simple full-moon opposite-Sun model, not an astronomical lunar ephemeris. Overhead/off-screen bodies are not forced into frame. Render-only rows do not add scene lighting.

## Shared celestial rotation

Sky Time now sends its daily X-axis hour angle to the star renderer, instead of adding time to the manual Y-axis catalog azimuth. Sun, Moon, atmospheric solar direction and simple star field use the same daily rotation, including seek/export and midnight wrap. Manual starRotation remains a local catalog orientation; horizon fade uses the rotated altitude. Rotation is runtime-only and no project data changes. This remains a simplified 24-hour celestial model; sidereal drift, lunar orbital drift and latitude are not modeled by the simple clock.

## Physical 3D clock sky (v0.58.1)
A clock-only sky now supplies a runtime analytic Sun/Moon sphere row in the shared celestial renderer. The existing explicit physical-system clip still takes precedence and retains its space-camera presets. The local ground observer is 2 metres above the equator, no axial tilt; the ground is still the atmosphere background, with below-horizon sphere rays culled. The same local frame supplies atmosphere solar direction, explicit Sun/Moon light direction, moon phase and sidereal star rotation. The lunar mean sidereal orbit is derived from the synodic month and annual orbit; stars rotate once per sidereal day. Clock-only visuals remain non-lighting and explicit hidden celestial disks stay hidden. Camera translation does not move the ground-sky observer. No project schema changes. Mean circular orbits, no calendar ephemeris, latitude, obliquity, lunar surface data or finite solar penumbra yet. Existing manual celestial mode and explicit space observer remain unchanged.

## Calendar and geographic observer (v0.58.1)
New time clips default to calendar mode; existing clips lacking skyOrbitMode keep mean mode. Calendar fields: skyDate (1900–2100), skyLatitude north-positive, skyLongitude east-positive, skyUtcOffset hours, skyAxialTilt (default 23.4393°). Initial time is local civil time at the fixed offset; timeline seconds advance the date across midnight/leap days without frame accumulation. UTC approximates UT1. Low-order Keplerian solar and lunar elements, moving lunar node/perigee, leading lunar perturbations and distance variations are based on P. Schlyter's published astronomical formulae (https://www.stjarnhimlen.se/comp/ppcomp.html); sidereal time uses the standard GMST polynomial (https://aa.usno.navy.mil/faq/GAST). The local east/down/north basis is shared by body rays, explicit lights, atmosphere and procedural star directions. Sun altitude drives the day/night palette and star visibility, rather than clock hour alone. Approximate positions, not a validated JPL ephemeris; no refraction, nutation, precise UTC/UT1 conversion or penumbra. Explicit space system clips keep their prior model. The default date/location are deterministic examples, not inferred user location.

## Sky raster performance (v0.58.2)
Retain double-precision analytic spheres, 800px celestial and 320px atmosphere raster limits, same projection and shading. The celestial raster reuses ImageData and depth, clears/uploads previous and current projected bounds, culls spheres outside the horizon/frustum, avoids per-pixel vector allocations, shares sampled body positions and ignores ground-camera translation in its cache key. Empty sky does not blit a transparent surface. Atmosphere caches camera ray directions and reuses ImageData; scalar color evaluation retains existing palette and twilight equations. No time quantization, quality reduction, orbital changes or new GPU requirements. Shared preview/export paths are unchanged. Actual device frame rate and native Canvas upload performance require measurement.

## Private local sky snapshot (v0.58.3)
Time inspector offers two explicit buttons: current time only, and current location + time (5° grid). Device local civil date, minute of day and fixed UTC offset at acquisition become the initial clock values; rate and other properties are preserved. Both switch to calendar mode. The time-only button never invokes geolocation and retains coordinates. The combined button requests browser geolocation once with enableHighAccuracy:false, then immediately rounds latitude and longitude independently to nearest 5° in memory; only coarse values reach project settings and undo history. No raw-coordinate storage, logging, app network transmission, IP fallback, or watchPosition. Browser/OS location service may use precise coordinates internally; coarse coordinates still reveal a broad region. Permission denied, unsupported, timeout and stale selection leave settings unchanged. Explicit manual coordinates remain available. Secure context and browser/OS geolocation permissions may be required. Snapshot, not live tracking.

## Geographic sky orientation (v0.58.4)
Calendar sky now uses west/down/north (+X/+Y/+Z), matching the legacy camera whose forward is -Z. A south-facing observer sees east on the left and west on the right. The previous east/down/north mapping reflected the sky horizontally. The same corrected matrix drives stars, bodies, atmospheric direction and explicit scene lighting; geographic twilight uses the east/west X component, while legacy modes retain their prior Z convention. Geographic azimuth is atan2(-x,z), measured clockwise from north. Orbital elements, phase fraction, location fields, raster quality and manual/mean/space modes are unchanged. Existing calendar-mode camera keyframes may need horizontal re-aiming after the fix.
## Cumulus clouds (3D)

In **大気（青空）** or **統合環境**, enable **積雲を表示** under **積雲の分布** to populate the sky automatically. A newly added **積雲（3D）** item also defaults to a field, with a single-cloud mode available. Existing single-cloud projects retain their original mode. Cloud count (0–48), distribution width/depth, altitude and size variation, and seed control placement. The same seed and settings produce the same positions on every frame. Clouds cluster into irregular groups with clear gaps. Natural distribution supports per-cloud procedural shapes; classic distribution uses six reusable shapes and mirrored variants. When an atmosphere is visible, distant cloud colors blend toward the local sky color using its haze setting.

Cloud position and dimensions use project pixels, with 100 px = 1 m. The base altitude is positive upward. The default base is 1,000 m, with an 800 × 600 m footprint and a 500 m height envelope per cloud. Wind moves the clouds along X in metres per second. Position, dimensions and numeric settings support keyframes except the seed and count.

The renderer builds a seeded, bounded density field with a flatter base and rising lobes. Seeded rising cells grow in three dimensions, with smaller billows on their tops and sides and low fragments near the base. Smooth unions and coherent deformation blend the lobes; multi-scale noise varies the edge and internal density. The revised shape changes the appearance of existing cloud seeds while preserving their stored settings. Sun visibility is integrated on a cached light grid, with a bounded angular scattering approximation and a diffuse fill for softer interiors. This is an artistic approximation, not a full multiple-scattering simulation. It integrates density and approximate sunlight transmission along camera rays. An explicit Sun or Sky Time controls the lighting direction; otherwise the cloud's sun-height setting is used. Sunset color is an artistic tint. The same deterministic frame evaluation is used for preview and fixed-frame export. Sky layers use perspective rays even in orthographic projects. Cloud items are visual and do not add scene lighting or collision geometry. The CPU cloud raster is capped at 800 px on its longest side. Clouds are composited as sky layers behind scene objects; ground shadows, scene-depth intersections and full atmospheric multiple scattering are not implemented. Temperature remains independent.

`addSkies` accepts `skyType: "atmosphere"` or `"environment"` with `skyCloudEnabled: true`. Both accept `skyCloudCount`, `skyCloudSpreadX`, `skyCloudSpreadZ`, `skyCloudAltitudeVariation`, `skyCloudSizeVariation`, `skyCloudSeed`, `skyCloudX`, `skyCloudBase`, `skyCloudZ`, `skyCloudWidth`, `skyCloudDepth`, `skyCloudThickness`, and the cloud appearance settings. Standalone `skyType: "cloud"` accepts `skyCloudMode: "field"` or `"single"`. For example

```json
[{"addSkies":[{"start":0,"length":5,"layer":4,"sky":{"skyType":"atmosphere","props":{"skyCloudEnabled":true,"skyCloudCount":16,"skyCloudSeed":42}}}]}]
```

## Temperature sky item

Add **気温** under the Sky dialog's weather and atmosphere group. It stores `skyTemperature` in degrees Celsius, from -100 to 100, with a default of 20 and 0.1-degree input steps. It supports keyframes and project save/load. It currently has no visual effect and does not automatically change cloud or fog settings. No altitude lapse rate or humidity is defined yet.

```json
[{"addSkies":[{"start":0,"length":5,"layer":1,"sky":{"skyType":"temperature","props":{"skyTemperature":25}}}]}]
```

## Procedural weather field

Add **気象場（等圧線・水蒸気・風）** from Sky. Its analysis inset is a
top-down view of the horizontal field, independent of camera position. Gold
lines show equal pressure in hPa, blue shades show water-vapor mixing ratio
in g/kg, and white arrows show wind direction and relative speed. Select
individual views to inspect each field. The inset is included in fixed-frame
exports; disable the item or set its opacity to zero to hide it. When multiple
weather items overlap, the last visible one supplies the inset.

The seed defines a stationary, smooth pressure field. Wind follows an
approximation of flow along isobars with a component toward lower pressure,
plus a configurable background wind. The hemisphere changes the turning
direction. Water vapor is backtraced through this field using midpoint
integration. The time multiplier controls simulated seconds per timeline
second. Pressure, wind and vapor are procedural approximations, with bounded
integration steps for deterministic random-access frames. They do not solve
the full atmospheric equations. Cloud generation is optional as described below.
Field position and dimensions use project coordinates, with 100 px = 1 m.

For a cloud to follow the field, enable **気象場の風で移動** on its
積雲 item (or on the atmosphere that generates clouds). The nearest enabled
weather item at a higher layer supplies the wind. If none exists, the cloud
retains its X movement setting. Cloud trajectories are integrated from the
cloud's start position using its local timeline time and the weather time
multiplier. The field is evaluated beyond the inset bounds when needed.
Existing clouds retain their previous motion by default. Temperature remains
independent.

```json
[{"addSkies":[{"start":0,"length":5,"layer":4,"sky":{"skyType":"weather","props":{"skyWeatherSeed":42,"skyWeatherView":"all","skyWeatherPressureVariation":12,"skyWeatherContour":2,"skyWeatherVapor":10,"skyWeatherWindSpeed":8}}}]}]
```

All settings are stored in the sky item. Numeric settings support light
keyframes except the seed. The inset uses the most recent sampled settings.
Use the Chromium renderer for video output. The FFmpeg-only renderer does
not support light/sky items and rejects such projects.

## Condensation and cumulus

### 気象場から積雲を発生させる

天空の「気象場」で **凝結から積雲を生成** と **混合・蒸発を含む空気塊計算** をオンにします。
「解析表示の不透明度」を 0% にすると気象図が消えます。積雲アイテムは不要です。
「積雲の候補数」は上昇する空気塊の数です。十分な水蒸気や上昇がない候補には雲が現れません。
「気温」アイテムが上のレイヤーにあると、最も近い有効な気温を優先します。

| 設定 | JSON | 初期値と範囲 |
| --- | --- | --- |
| 混合・蒸発を含む空気塊計算 | `skyWeatherPhysicalClouds` | オフ。従来の凝結計算を維持 |
| 周囲の気温減率 | `skyWeatherLapseRate` | 6.5 ℃/km、0〜12 |
| 周囲の空気との混合 | `skyWeatherEntrainment` | 0.8 /km、0〜5。大きいほど上昇中に周囲の空気を取り込む |

上昇中の温度と水滴量を高度 50 m ごとに計算し、凝結による加熱と蒸発による冷却を近似します。
上昇気流の空間変動が有効な場合、雲の中の 3×3 地点で上昇速度と空気塊を個別に計算します。
高さ方向の水滴量を補間し、局所的に高く発達する部分を描画します。水滴分布は見た目と遮光で共用します。
空間変動が 0 の場合は一様な空気塊を使います。上昇が止まると周囲の空気と混ざって雲が薄れます。
物理空気塊計算では、複数の発生域から移動する粒子の密度を合成します。粒子は上昇しながら広がり、
風による変形と混合による減衰を近似します。描画と遮光は同じ密度場を参照し、任意の時刻に再計算できます。
繰り返しを有効にした場合、各周期の最初の 65% で上昇し、残りの 35% で空気が入れ替わります。
繰り返しを無効にした場合は「上昇時間の上限」で上昇が止まります。

上昇速度と周囲の湿度分布を与える近似です。雲の候補位置や細かな凹凸には既存の積雲描画を使います。
流体の相互作用、氷晶、降水はこの計算には含みません。現在時刻の設定から毎回計算するため、
キーで変えた値はそのフレームの上昇過程全体に適用されます。プレビュー・ブラウザ内・PC Chromium
の固定フレームで同じ計算を使います。FFmpeg 単独経路では環境アイテムを扱えません。

次の例では 3 秒の間に発生・成長・消散を観察できます。再生時刻 1 秒付近を確認してください。

```json
[{"addSkies":[{"start":0,"length":3,"layer":4,"sky":{"skyType":"weather","props":{
  "skyWeatherCondensation":true,"skyWeatherPhysicalClouds":true,"skyWeatherOpacity":0,
  "skyWeatherCloudCount":1,"skyWeatherCloudAge":0,"skyWeatherLiftDuration":120,
  "skyWeatherTimeScale":120,"skyWeatherVapor":14,"skyWeatherVaporVariation":0,
  "skyWeatherUpdraft":5,"skyWeatherUpdraftVariation":0,"skyWeatherWindSpeed":0,
  "skyWeatherPressureVariation":0,"skyWeatherLapseRate":6.5,"skyWeatherEntrainment":0.8,
  "skyWeatherZ":-140000,"skyWeatherWidth":200000,"skyWeatherDepth":200000
}}}]}]
```

### Original parcel model

Enable **凝結から積雲を生成** on a weather item. Candidate clouds are placed
within its horizontal area. A parcel uses the local pressure and advected
water-vapor mixing ratio, rises at the configured updraft speed, and starts
condensing when its mixing ratio reaches saturation. The calculated lifting
condensation level sets the cloud base. The remaining rise sets cloud depth.
Liquid water at the parcel top controls optical density, which increases
above the base. Dry or insufficiently lifted parcels produce no cloud.

The temperature comes from the nearest enabled **気温** item above the
weather item, or from **地表の気温** when none is present. Ground altitude is
in metres. Initial rise age makes clouds visible at the first frame; timeline
time advances it by the weather time multiplier up to the configured limit.
The updraft varies smoothly in space. Existing manually placed clouds remain
unchanged. Set the analysis opacity to zero to hide the inset while retaining
the weather field and generated clouds.

This is a bounded parcel approximation. It uses a liquid-water saturation
formula, an exponential pressure profile, dry and moist lapse rates, and a
10 km maximum rise. It does not solve fluid dynamics, precipitation, ice
microphysics, or feedback between neighboring parcels. The temperature used
by the parcel is limited to -60–60 °C. Generated clouds use the existing 3D
volume renderer and its approximate sunlight scattering.

```json
[{"addSkies":[{"start":0,"length":5,"layer":4,"sky":{"skyType":"weather","props":{"skyWeatherCondensation":true,"skyWeatherOpacity":0,"skyWeatherVapor":14,"skyWeatherUpdraft":2.5,"skyWeatherCloudAge":900,"skyWeatherCloudCount":8}}},{"start":0,"length":5,"layer":5,"sky":{"skyType":"temperature","props":{"skyTemperature":20}}}]}]
```

## 雲の自然な分布

日中の積雲では、太陽方向の光の通りやすさと、真上の空から届く光を密度格子上で別々に求めます。雲底に回り込む光も近似して、厚い部分には淡い青灰色の影を残します。太陽高度が低いときや夕焼け、積乱雲では雲底の補正を抑えます。近くの雲の細かな渦には、密度と光の参照位置を一緒にずらして陰影を付けます。

積雲の一部を風下へちぎれさせるには「積雲の寿命（秒・0で無効）」を設定します。単体なら寿命の約4割から端が離れ、後半に薄くなって消えます。見える隙間は種や視点、風向きで変わります。初期値の0ではこの成長・分離・消散は起きません。分離は密度の一部を時間に応じて移動する近似で、同じ時刻に戻すと同じ形を再現します。

積雲の密度は、共通の雲底から伸びる複数の上昇域と、その表面に重なる小さな膨らみから作ります。さらに、種に応じた三次元の細胞状ノイズで密度を削り、雲の縁と内部に細かな濃淡を加えます。物理気象の上昇粒子を使う場合も同じ密度処理を通り、太陽光と影はその密度場を参照します。新しい保存項目はありません。従来の設定を読み込めますが、積雲の見た目は更新されます。

地表への雲影では、厚い雲の周囲から届く拡散光を簡易的に加えます。雲内部の多重散乱を厳密に解く方式ではありません。

「雲の配置」を自動にして「雲の分布方式」を「自然な群れ」にすると、湿った領域に雲が集まり、離れた雲と晴れ間ができます。近い雲の大きさと雲底高度には緩やかな相関があり、寿命を設定した場合は発生・消散の時刻も雲ごとに変わります。分布幅・奥行き・高度・大きさのばらつきで調整できます。同じシードと設定では配置が再現されます。

新しく追加する天空・積雲は自然な群れを使用します。既存プロジェクトは従来の分布を維持し、設定から切り替えられます。JSONでは `skyCloudDistribution` に `natural` または `classic` を指定します。自然な群れの「形状のばらつき」は `skyCloudShapeVariation`（0〜100）で調整できます。0では6種類の形状を使い、値を上げると雲ごとに上昇気流の位置、塔の数、高さ、傾き、膨らみが変わります。形状を増やすほど初回描画の計算量が増えます。

## 積乱雲・降雨・雷

「積雲（3D）」の「積乱雲モード」を有効にすると、上昇する雲の上部に広がるかなとこ状の雲を描画する。「積乱雲の降雨量」で雨の密度を調整し、「積乱雲の雷を表示」で枝分かれした雷を有効にする。地表高度は Y 上向きを正として px で指定する。雷の発生間隔は秒単位で、実際の発生時刻はシードから決まる。

寿命を設定した場合、発達後半に雨と雷が現れ、消散時に弱まる。寿命が 0 の場合は一定の強さで動作する。座標、雨、雷の時刻は同じシードと時間から再現できる。既存の雲では積乱雲モードは初期無効。

```json
[{"addSkies":[{"start":0,"length":12,"layer":4,"sky":{"skyType":"cloud","props":{"skyCloudMode":"single","skyCloudStorm":true,"skyCloudStormRain":75,"skyCloudStormLightning":true,"skyCloudStormInterval":4,"skyCloudStormGround":0,"skyCloudBase":100000,"skyCloudThickness":120000,"skyCloudZ":-400000}}}]}]
```

プレビューとブラウザ・PC Chromium 固定フレームで同じ描画を使用する。FFmpeg 単独経路は天空描画に対応しない。降雨は上限180本の線分による近似で、地面・物体との衝突や水滴の反射は計算しない。雷の発光は雲の内部と稲妻に限り、地表への照明や音は含まない。気象流体・氷晶・降水の厳密な計算は行わない。
