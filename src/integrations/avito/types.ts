export interface AvitoAccountIdentity {
  id: number;
  raw: Readonly<Record<string, unknown>>;
}

export interface AvitoPort {
  getAccountIdentity(): Promise<AvitoAccountIdentity>;
}

export type AvitoErrorCode =
  | "CONFIG"
  | "AUTH"
  | "HTTP"
  | "CONTRACT"
  | "TIMEOUT";

export class AvitoIntegrationError extends Error {
  constructor(
    message: string,
    readonly code: AvitoErrorCode,
    readonly status?: number,
  ) {
    super(message);
    this.name = "AvitoIntegrationError";
  }
}
