const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Expo's development virtual env module reads .env files independently of the
// CLI loader. Honor an explicit shell-only launch for that module as well.
if (process.env.EXPO_NO_DOTENV === '1') {
  const existing = config.resolver.blockList;
  config.resolver.blockList = [
    ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
    /[/\\]\.env(?:\.(?:local|development|production)(?:\.local)?)?$/,
  ];
}

// Watch all files in the monorepo
config.watchFolders = [workspaceRoot];

// Let Metro handle symlinks
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// Force Metro to resolve to a single instance of React
config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Ensure react and react-native resolve to the mobile app's node_modules
  if (moduleName === 'react' || moduleName === 'react-native' || moduleName === '@tanstack/react-query') {
    const modulePath = path.resolve(
      projectRoot,
      'node_modules',
      moduleName
    );
    return {
      filePath: require.resolve(moduleName, {
        paths: [projectRoot],
      }),
      type: 'sourceFile',
    };
  }

  // Otherwise, use the default resolver
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
