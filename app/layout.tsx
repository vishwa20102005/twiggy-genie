
export const metadata = { title: "Twiggy Genie — order food from any AI assistant, over MCP",
  description: "Twiggy commerce backend + MCP server + Genie web agent. Guardrails in code: allergens, diet, confirmation before ordering." };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body style={{ margin: 0 }}>{children}</body></html>;
}
