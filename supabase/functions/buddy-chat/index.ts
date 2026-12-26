// Deny-all stub for the retired public model and scrape gateway.
//
// The chat gateway moved to the Next.js route /api/chat. This Edge Function
// keeps its URL but accepts no caller: no service-role query, no provider call,
// no Firecrawl scraping, no model key. Deploy this stub first, then verify an
// anon-key request to this URL returns 401.
Deno.serve(() => new Response(
  JSON.stringify({
    error: 'This endpoint is retired.',
    code: 'unauthorized',
    nextStep: 'Use the Buddy app.',
  }),
  {
    status: 401,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  },
))
