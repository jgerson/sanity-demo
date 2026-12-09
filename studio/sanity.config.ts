import {defineConfig} from 'sanity'
import {structureTool} from 'sanity/structure'
import {visionTool} from '@sanity/vision'
import {schemaTypes} from './schemaTypes'

const shared = {
  projectId: 'iq44uw6j',
  plugins: [structureTool(), visionTool()],
  schema: {types: schemaTypes},
}

// Two workspaces on the same schema: the original demo content, and the
// Nextcloud User Manual import (CC BY 3.0, see the README).
export default defineConfig([
  {...shared, name: 'default', title: 'Knowledge Base', subtitle: 'production', basePath: '/production', dataset: 'production'},
  {...shared, name: 'nextcloud', title: 'Nextcloud manual', subtitle: 'nextcloud', basePath: '/nextcloud', dataset: 'nextcloud'},
])
