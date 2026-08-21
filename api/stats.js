const tunnelStore = require('../lib/tunnel-store');
const { formatBytes } = require('../lib/utils');
const config = require('../config/tunnel.config');

/**
 * Estatísticas e métricas operacionais
 * @param {import('http').IncomingMessage} req 
 * @param {import('http').ServerResponse} res 
 */
module.exports = (req, res) => {
  const metrics = tunnelStore.getMetrics();

  const formattedStats = {
    domain: config.domain,
    uptimeSeconds: metrics.uptimeSeconds,
    activeTunnelsCount: metrics.activeTunnelsCount,
    pendingRequestsCount: metrics.pendingRequestsCount,
    totals: {
      tunnelsCreated: metrics.stats.totalCreatedTunnels,
      requestsServed: metrics.stats.totalServedRequests,
      errorsCount: metrics.stats.totalErrors,
      dataTransferred: formatBytes(metrics.stats.totalBytesTransferred),
      bytesRaw: metrics.stats.totalBytesTransferred
    },
    activeTunnels: metrics.activeTunnels.map(t => ({
      id: t.id,
      user: t.user || 'anonymous',
      hasBasicAuth: Boolean(t.hasBasicAuth),
      url: `${config.protocol}://${config.domain}/t/${t.id}`,
      connectedAt: t.createdAt,
      lastHeartbeat: t.lastPing,
      requests: t.totalRequests,
      transferred: formatBytes(t.bytesTransferred)
    }))
  };

  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache'
  });
  res.end(JSON.stringify(formattedStats, null, 2));
};
