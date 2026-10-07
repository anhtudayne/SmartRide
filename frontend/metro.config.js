const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Override resolution for @vietmap/vietmap-gl-react-native to use src/index.ts
// which contains full TypeScript types for Codegen
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@vietmap/vietmap-gl-react-native') {
    return {
      filePath: path.resolve(
        __dirname,
        'node_modules/@vietmap/vietmap-gl-react-native/src/index.ts'
      ),
      type: 'sourceFile',
    };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
