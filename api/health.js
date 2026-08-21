const tunnelStore = require('../lib/tunnel-store');
const config = require('../config/tunnel.config');

/**
 * Health check endpoint
 * @param {import('http').IncomingMessage} req 
 * @param {import('http').ServerResponse} res 
 */
module.exports = (req, res) => {
  const metrics = tunnelStore.getMetrics();

  const response = {
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
    service: 'j_connect',
    domain: config.domain,
    activeTunnels: metrics.activeTunnelsCount,
    uptime: `${metrics.uptimeSeconds}s`
  };

  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache, no-store, must-revalidate'
  });
  res.end(JSON.stringify(response, null, 2));
};
