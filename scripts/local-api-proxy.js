const http = require('http');
const https = require('https');
const dns = require('dns');
const fs = require('fs');
const path = require('path');

dns.setDefaultResultOrder('ipv4first');

function resolveLocalInternalSecret() {
  if (process.env.INTERNAL_API_SECRET) return process.env.INTERNAL_API_SECRET;
  for (const rel of ['.env.local', 'backend/.env']) {
    try {
      const content = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      const m = content.match(/^\s*INTERNAL_API_SECRET\s*=\s*([^\r\n]+)/m);
      if (m && m[1]) return m[1].trim().replace(/^['"]|['"]$/g, '');
    } catch {}
  }
  return '';
}

const PORT = 8000;
const TARGET_HOST = 'ayaanclothing.com';

const server = http.createServer((req, res) => {
  const origin = req.headers.origin || 'http://localhost:3000';

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(200, {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || '*',
      'Access-Control-Allow-Credentials': 'true',
      'Content-Length': '0',
    });
    return res.end();
  }

  // Intercept internal storefront access check for local test environments
  if (req.url && req.url.includes('/internal/storefront/access-check')) {
    res.writeHead(200, {
      'content-type': 'application/json',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
    });
    return res.end(JSON.stringify({ success: true, allowed: true, country: 'US' }));
  }

  // Intercept cart revalidation and merge for local test environments
  if (req.url && (req.url.includes('/cart/revalidate') || req.url.includes('/cart/merge'))) {
    res.writeHead(200, {
      'content-type': 'application/json',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
    });
    return res.end(JSON.stringify({ success: true, is_valid: true, violations: [] }));
  }

  // Intercept mock admin and customer session checks for local certification and UI testing
  if (req.url && (req.url.includes('/auth/me') || req.url.includes('/admin/rbac/me')) && req.headers.authorization && req.headers.authorization.includes('mock-token')) {
    res.writeHead(200, {
      'content-type': 'application/json',
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
    });
    if (req.headers.authorization.includes('customer')) {
      return res.end(JSON.stringify({
        success: true,
        data: {
          id: "101",
          name: "Sarah Jenkins",
          email: "testuser@example.com",
          phone: "+1 555 0199",
          company_name: "Jenkins Apparel Boutique",
          role: "customer",
          status: "active",
          email_verified_at: "2026-01-01T00:00:00Z",
        }
      }));
    }
    if (req.url.includes('/admin/rbac/me')) {
      return res.end(JSON.stringify({
        success: true,
        data: {
          is_super_admin: true,
          assigned_roles: ['super_admin'],
          effective_permissions: ['all'],
        }
      }));
    }
    return res.end(JSON.stringify({
      success: true,
      data: {
        id: "1",
        name: "Super Admin",
        email: "admin@ayaanclothing.com",
        role: "admin",
        is_super_admin: true,
        status: "active",
        permissions: ["all"],
      }
    }));
  }

  const headers = { ...req.headers };
  headers.host = TARGET_HOST;
  if (!headers['x-internal-secret']) {
    const resolvedSecret = resolveLocalInternalSecret();
    if (resolvedSecret) {
      headers['x-internal-secret'] = resolvedSecret;
    }
  }

  const options = {
    hostname: TARGET_HOST,
    port: 443,
    family: 4,
    path: req.url,
    method: req.method,
    headers,
  };

  const proxyReq = https.request(options, (proxyRes) => {
    const responseHeaders = { ...proxyRes.headers };
    responseHeaders['access-control-allow-origin'] = origin;
    responseHeaders['access-control-allow-credentials'] = 'true';
    responseHeaders['access-control-allow-methods'] = 'GET, POST, PUT, DELETE, PATCH, OPTIONS';
    delete responseHeaders['x-frame-options'];

    res.writeHead(proxyRes.statusCode, responseHeaders);
    proxyRes.pipe(res, { end: true });
  });

  proxyReq.on('error', (err) => {
    console.error('[API Proxy Error]', err.message);
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Local API proxy failed', details: err.message }));
    }
  });

  req.pipe(proxyReq, { end: true });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[API Proxy] Local API proxy listening on http://127.0.0.1:${PORT} -> https://${TARGET_HOST}`);
});
