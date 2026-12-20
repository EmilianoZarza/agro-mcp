export interface ToolTextResponse {
  [key: string]: unknown;
  content: Array<{
    type: "text";
    text: string;
  }>;
  isError?: boolean;
}

export function jsonResponse(data: unknown): ToolTextResponse {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

export function errorResponse(toolName: string, error: unknown): ToolTextResponse {
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: `Error ejecutando ${toolName}: ${message}`,
      },
    ],
  };
}
