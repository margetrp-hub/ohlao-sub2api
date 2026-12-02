import overview from './admin/overview'
import resources from './admin/resources'

// Includes overview (dashboard, users), resources.usage, and the shared date-picker range label
// so user workspace routes render without downloading the heavy admin-only dictionaries.
export default {
  ...overview,
  usage: resources.usage,
  ops: {
    systemLogs: {
      timeRange: 'Time Range'
    }
  }
}
