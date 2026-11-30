export interface HealthResponse {
  status: "ok" | "error";
  timestamp: string;
}

export interface ApiErrorResponse {
  statusCode: number;
  message: string;
  error?: string;
}
