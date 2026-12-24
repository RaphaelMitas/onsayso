import { AuthConfig } from 'convex/server';
import { env } from './_generated/server';

const clientId = env.WORKOS_CLIENT_ID;
const demoIssuer = env.CONVEX_SITE_URL;

export default {
  providers: [
    {
      type: 'customJwt',
      issuer: 'https://api.workos.com/',
      algorithm: 'RS256',
      jwks: `https://api.workos.com/sso/jwks/${clientId}`,
      applicationID: clientId,
    },
    {
      type: 'customJwt',
      issuer: `https://api.workos.com/user_management/${clientId}`,
      algorithm: 'RS256',
      jwks: `https://api.workos.com/sso/jwks/${clientId}`,
    },
    {
      type: 'customJwt',
      issuer: `${demoIssuer}/demo`,
      algorithm: 'ES256',
      jwks: `${demoIssuer}/demo/jwks`,
      applicationID: 'demo',
    },
  ],
} satisfies AuthConfig;
