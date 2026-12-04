# Route Pack maps use MapLibre with downloaded OpenStreetMap tiles

A Route Pack's map has to work where there is no signal, which on most Routes means most of the trek. So each Route Pack defines a map area, and the app downloads the tiles for that area to the phone before the trek. The map is drawn with MapLibre (`@maplibre/maplibre-react-native` on phones, `maplibre-gl` on the web) from OpenStreetMap-based vector tiles, which already include the trails and villages on Nepal's main Routes. GPS works without signal, so the person's position is shown on the downloaded map.

## Considered options

- **Mapbox.** Good offline support, but it is paid, needs an access token, and its terms limit offline caching, which is exactly our use.
- **react-native-maps.** It uses Apple and Google maps, which have no offline area download we can control, so it would fail on the trail.
- **A static drawn map image per Route.** Cheap and always offline, but there is no zoom and no GPS position, and the team would have to redraw it whenever a Teahouse is added.

## Consequences

- MapLibre is a native module, so the app can no longer run in Expo Go. Development needs a development build (`npx expo run:ios|android` or `eas build --profile development`).
- We need a tile source whose terms allow offline download: either a provider that permits it or hosting our own tile extract for Nepal. Public OpenStreetMap servers must not be bulk-downloaded from.
- Each Route Pack needs a map area. The download size grows with the area and the highest zoom level, so long Routes like the Annapurna Circuit need a zoom limit.
- The OpenStreetMap credit has to appear on the map.
