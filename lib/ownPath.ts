const OWN_PATH = /^\/(?!\/)[\w/-]*(\?[\w=]*)?$/;

export const ownPath = (path: unknown) => (typeof path === 'string' && OWN_PATH.test(path) ? path : '/');
