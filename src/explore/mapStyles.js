// For heavier production use, move satellite and terrain tiles to a keyed provider such as MapTiler or Stadia.
const glyphs = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

export const MAP_STYLES = {
  Standard: 'https://tiles.openfreemap.org/styles/liberty',
  Satellite: {
    version: 8, glyphs,
    sources: { imagery: {
      type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256, maxzoom: 19, attribution: 'Tiles &copy; Esri'
    } },
    layers: [{ id: 'imagery', type: 'raster', source: 'imagery' }]
  },
  Terrain: {
    version: 8, glyphs,
    sources: { terrain: {
      type: 'raster', tiles: ['https://a.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://b.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://c.tile.opentopomap.org/{z}/{x}/{y}.png'],
      tileSize: 256, maxzoom: 17, attribution: 'Map data &copy; OpenStreetMap contributors, SRTM | Map style &copy; OpenTopoMap (CC-BY-SA)'
    } },
    layers: [{ id: 'terrain', type: 'raster', source: 'terrain' }]
  }
};
