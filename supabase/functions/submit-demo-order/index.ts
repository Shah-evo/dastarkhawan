// Retired endpoint: old cached pages cannot submit fictional orders.
Deno.serve(() => new Response(JSON.stringify({error:"This ordering endpoint has been retired."}),{status:410,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}}));
