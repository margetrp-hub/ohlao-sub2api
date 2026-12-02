import overview from './admin/overview'
import resources from './admin/resources'

// 包含概览（dashboard/users）、用量（resources.usage）与日期选择器共用的 timeRange 标签，
// 使普通用户工作台无需下载体量庞大的纯管理员字典（accounts/settings/channels/ops 等）。
export default {
  ...overview,
  usage: resources.usage,
  ops: {
    systemLogs: {
      timeRange: '时间范围'
    }
  }
}
