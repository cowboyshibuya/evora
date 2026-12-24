/** Set EVORA_TEST_PORT when another program already uses the default port. */
export const TEST_PORT = Number(process.env.EVORA_TEST_PORT || 3001);
export const TEST_URL = `http://localhost:${TEST_PORT}`;
