
import React from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";
import { QuizAttempts } from "./index";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element not found.");
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  createRoot(rootElement).render(
    <div style={{
      fontFamily: "Arial, sans-serif",
      padding: "40px",
      color: "#171B2D"
    }}>
      <h2>Supabase configuration required</h2>
      <p>
        Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
        to your .env.local file.
      </p>
    </div>
  );
} else {
  const supabase = createClient(supabaseUrl, supabaseAnonKey);

  createRoot(rootElement).render(
    <React.StrictMode>
      <QuizAttempts supabase={supabase} />
    </React.StrictMode>
  );
}
