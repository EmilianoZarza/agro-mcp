import { CORS_HEADERS, createHealthResponse } from "../src/http-handler.js";

export function GET(): Response {
  return createHealthResponse();
}

export function OPTIONS(): Response {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}
