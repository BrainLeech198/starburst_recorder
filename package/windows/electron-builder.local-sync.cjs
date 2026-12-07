// Keep the canonical build options in package.json, while adding only the Worker
// runtime files required by the Windows local sync server.
const { build } = require('../../package.json')

function asArray(value) {
  if (value == null) return []
  return Array.isArray(value) ? value : [value]
}

module.exports = {
  ...build,
  extraResources: [
    ...asArray(build.extraResources),
    { from: 'worker/cloud-sync/src', to: 'worker/cloud-sync/src', filter: ['**/*'] },
    { from: 'worker/cloud-sync/migrations', to: 'worker/cloud-sync/migrations', filter: ['**/*'] },
    { from: 'worker/cloud-sync/package.json', to: 'worker/cloud-sync/package.json' },
  ],
}
