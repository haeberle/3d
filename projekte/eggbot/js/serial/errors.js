// Fehlerklassen mit stabilen Codes, damit Oberfläche und Tests sie unterscheiden können.

export class DeviceError extends Error {
  /**
   * @param {string} code  maschinenlesbarer Code
   * @param {string} message  deutsche Meldung für die Oberfläche
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'DeviceError';
    this.code = code;
    this.details = details;
  }
}

export const ErrorCode = Object.freeze({
  TIMEOUT: 'timeout',
  DISCONNECTED: 'disconnected',
  CLOSED: 'closed',
  FIRMWARE_REJECTED: 'firmware-rejected',
  NOT_VERIFIED: 'not-verified',
  INCOMPATIBLE: 'incompatible',
  NO_RESPONSE: 'no-response',
  ABORTED: 'aborted',
  LIMIT: 'limit',
  FLASH_NO_SYNC: 'flash-no-sync',
  FLASH_SIGNATURE: 'flash-signature',
  FLASH_TOO_LARGE: 'flash-too-large',
  FLASH_VERIFY: 'flash-verify',
  FLASH_PROTOCOL: 'flash-protocol',
  FLASH_CHECKSUM: 'flash-checksum',
  FLASH_HEX: 'flash-hex',
  FLASH_BOARD: 'flash-board',
  FLASH_VERSION: 'flash-version',
});

export const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
