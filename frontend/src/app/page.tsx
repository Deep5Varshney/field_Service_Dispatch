"use client";

import { useEffect, useState } from "react";

export default function HomePage() {
  const [apiStatus, setApiStatus] = useState<string>("Checking backend...");
  const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const cleanMatch = rawApiUrl.match(/https?:\/\/[^\s\]),]+/);
  const apiUrl = (cleanMatch ? cleanMatch[0] : rawApiUrl).replace(/\/+$/, "");

  useEffect(() => {
    fetch(`${apiUrl}/health`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        setApiStatus(`Connected (${data.status}, DB: ${data.database})`);
      })
      .catch((err) => {
        setApiStatus(`Connection error: ${err.message}`);
      });
  }, [apiUrl]);

  return (
    <main className="min-h-screen p-8 font-sans">
      <h1 className="text-2xl font-bold">Field Service Dispatch</h1>
      <p className="mt-3 text-sm text-gray-700">
        Backend URL: <code className="font-mono">{apiUrl}</code>
      </p>
      <p className="mt-2 text-sm font-medium">API Status: {apiStatus}</p>
    </main>
  );
}