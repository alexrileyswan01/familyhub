module.exports = function (api) {
  api.cache(true);
  // babel-preset-expo (SDK 54+) wires up the Reanimated/worklets plugin automatically.
  return { presets: [['babel-preset-expo', { unstable_transformImportMeta: true }]] };
};
