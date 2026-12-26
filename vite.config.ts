import { createRequire } from 'node:module'
import path from 'node:path'
import { resolveProjectPath } from 'wasp/dev'
import { defineConfig, searchForWorkspaceRoot } from 'vite'

const projectRequire = createRequire(
  path.resolve(resolveProjectPath('./package.json')),
)

export default defineConfig({
  resolve: {
    // Wasp's generated client installs its own, newer React. Two Reacts on one
    // page crash it, so always use the version from this project.
    alias: [
      'react',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'react-dom',
      'react-dom/client',
    ].map(id => ({
      find: new RegExp(`^${id}$`),
      replacement: projectRequire.resolve(id),
    })),
  },
  server: {
    open: false,
    fs: {
      allow: [
        // Keeping the original behaviour how Vite searches for the workspace root
        // https://vitejs.dev/config/server-options#server-fs-allow
        searchForWorkspaceRoot(process.cwd()),
        // Allow serving files from the node_modules/@fontsource directory
        // (using Wasp's helper to resolve project path)
        resolveProjectPath('./node_modules/@fontsource-variable'),
        // resolveProjectPath('./node_modules/@fontsource'), // If you use a non-variable font
      ],
    },
  },
})
