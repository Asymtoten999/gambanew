import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://kzawcmtwawfgybmpyxfq.supabase.co'; // replace
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt6YXdjbXR3YXdmZ3libXB5eGZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI2NDI2OTAsImV4cCI6MjA4ODIxODY5MH0.N3z3KPk_hsrXd2qodq7U0yn3hM8zgMt1PCVk4zCyl0E'; // replace

export const supabase = createClient(supabaseUrl, supabaseAnonKey);