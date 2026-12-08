import type { FastifyRequest } from 'fastify';
import type { AppAt } from '@headless-lms/core/organizations';
import { webOrigin } from '@headless-lms/core/shared/network';
import type { Container } from '../app/container.js';

export function requestDomain(request: FastifyRequest): string | null {
  return webOrigin(request.headers.origin) ?? webOrigin(request.headers.referer);
}

const lookups = new WeakMap<FastifyRequest, Promise<AppAt | null>>();

export function requestApp(
  container: Pick<Container, 'apps' | 'requestContext' | 'sharedStudentOrigin'>,
  request: FastifyRequest,
): Promise<AppAt | null> {
  const known = lookups.get(request);
  if (known) {
    return known;
  }
  const domain = requestDomain(request);
  if (domain === container.sharedStudentOrigin && request.headers['x-lms-student-portal'] !== '1') {
    return Promise.resolve(null);
  }
  const lookup = domain
    ? container.apps.at(domain).then((at) => {
        if (at) {
          container.requestContext.set({ appId: at.app.id });
        }
        return at;
      })
    : Promise.resolve(null);
  lookups.set(request, lookup);
  return lookup;
}
