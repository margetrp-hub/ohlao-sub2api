import adminAccessKeys from './adminAccessKeys'
import mcp from './mcp'
import landing from './landing'
import common from './common'
import dashboard from './dashboard'
import channelMonitorV2 from './channelMonitorV2'
import batchImage from './batchImage'
import adminOverview from './admin-overview'
import misc from './misc'
import workbench from './workbench'
import modelJourney from './modelJourney'
import connection from './connection'
import subsite from './subsite'
import tickets from './tickets'
import team from './team'
import ipWhitelist from './ipWhitelist'

export default {
  adminAccessKeys,
  mcp,
  ...landing,
  ...common,
  ...dashboard,
  ...channelMonitorV2,
  ...batchImage,
  admin: adminOverview,
  ...misc,
  workbench,
  ...modelJourney,
  connection,
  subsite,
  ...tickets,
  ...team,
  ...ipWhitelist,
}
