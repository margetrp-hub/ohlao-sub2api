import channels from './admin/channels'
import accounts from './admin/accounts'
import resources from './admin/resources'
import ops from './admin/ops'
import settings from './admin/settings'
import audit from './admin/audit'
import promptAudit from './admin/promptAudit'
import plugins from './admin/plugins'

export default {
  admin: {
    ...channels,
    ...accounts,
    ...resources,
    ...ops,
    ...settings,
    ...audit,
    ...promptAudit,
    ...plugins
  }
}
