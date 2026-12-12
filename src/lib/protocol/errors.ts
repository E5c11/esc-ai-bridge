/** Every protocol check fails with this error, so callers can tell protocol failures from programming errors. */
export class ProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProtocolError";
  }
}
