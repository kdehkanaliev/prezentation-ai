const path = require('path');

module.exports = (request, options) => {
  const rootDir = options.rootDir || process.cwd();
  const basedir = options.basedir || '';
  const projectRoots = [path.join(rootDir, 'src'), path.join(rootDir, 'test')];
  const isProjectFile = projectRoots.some(
    (projectRoot) =>
      basedir === projectRoot || basedir.startsWith(projectRoot + path.sep),
  );
  const hasKnownExtension = /\.(?:js|ts|json|mjs|cjs)$/.test(request);

  if (isProjectFile && request.startsWith('.') && !hasKnownExtension) {
    try {
      return options.defaultResolver(`${request}.ts`, options);
    } catch {
      return options.defaultResolver(request, options);
    }
  }

  return options.defaultResolver(request, options);
};
