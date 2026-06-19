import { useState } from "react";
import { Sparkles, BrainCircuit, RefreshCw, AlertCircle, ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export function AIExecutiveSummary({ portfolioData }: { portfolioData: any }) {
  const [summary, setSummary] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(true);

  const generateSummary = async () => {
    setIsLoading(true);
    setError(null);
    setIsOpen(true);
    try {
      const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error("Missing VITE_GEMINI_API_KEY in .env file. Please add it to enable AI features.");
      }

      const prompt = `
คุณคือสุดยอดผู้บริหาร PMO (Project Management Office) ระดับโลก
จงอ่านข้อมูล Portfolio ต่อไปนี้ โดยเฉพาะส่วน "latestLog" ของแต่ละโปรเจกต์ ซึ่งเป็นอัปเดตล่าสุดจาก PM ในรอบสัปดาห์ที่ผ่านมา
จงเขียน "Weekly Executive Digest" (สรุปความคืบหน้ารายสัปดาห์) สั้นๆ กระชับๆ (ไม่เกิน 3-4 ย่อหน้า) เป็นภาษาไทย
- อธิบายภาพรวมว่าสัปดาห์นี้มีอะไรคืบหน้าบ้าง (ดูจาก latestLog)
- โปรเจกต์ไหนมีอุปสรรคอะไรที่น่าเป็นห่วง (ดูจาก latestLog หรือ SPI/CPI ที่ต่ำ)
- ให้คำแนะนำสั้นๆ ว่าสัปดาห์หน้าผู้บริหารควรโฟกัสอะไร

Data:
${JSON.stringify(portfolioData, null, 2)}
      `;

      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.4 }
        }),
      });

      if (!response.ok) {
        let errorMsg = response.statusText;
        try {
          const errData = await response.json();
          if (errData.error?.message) {
            errorMsg = errData.error.message;
          }
        } catch (e) {}
        throw new Error(`AI Error: ${errorMsg}`);
      }

      const data = await response.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      
      if (text) {
        setSummary(text);
      } else {
        throw new Error("Empty response from AI");
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const renderMarkdown = (text: string) => {
    // Replace **text** with <strong>text</strong> and \n with <br/>
    let html = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');
    // We shouldn't globally replace \n with <br/> if we use whitespace-pre-wrap, 
    // but just to be safe with margins, we can keep whitespace-pre-wrap and not inject <br/>.
    return { __html: html };
  };

  return (
    <div className="rounded-xl border bg-gradient-to-br from-indigo-500/5 to-purple-500/5 dark:from-indigo-500/10 dark:to-purple-500/10 shadow-sm relative transition-all duration-300">
      <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-indigo-500 to-purple-500 rounded-t-xl" />
      
      <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer" onClick={() => summary && setIsOpen(!isOpen)}>
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-500/10 rounded-lg shrink-0">
            <BrainCircuit className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h3 className="font-semibold text-lg text-foreground flex items-center gap-2">
              AI Executive Summary
              {summary && (
                <span className="text-muted-foreground hover:text-foreground transition-colors ml-1">
                  {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </span>
              )}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">Powered by Gemini 3.1 Flash Lite</p>
          </div>
        </div>
        
        <div className="shrink-0" onClick={e => e.stopPropagation()}>
          <Button 
            variant={summary ? "outline" : "default"} 
            size="sm" 
            onClick={generateSummary} 
            disabled={isLoading}
            className={summary ? "shadow-sm" : "shadow-md bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white border-0"}
          >
            {isLoading ? (
              <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4 mr-2" />
            )}
            {summary ? "Regenerate" : "Generate Summary"}
          </Button>
        </div>
      </div>

      {isOpen && (
        <div className="px-5 pb-5 pt-2 border-t border-indigo-500/10">
          {error && (
            <Alert variant="destructive" className="mb-4">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Error</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {summary ? (
            <div 
              className="prose prose-sm dark:prose-invert max-w-none prose-p:leading-relaxed whitespace-pre-wrap text-sm text-foreground/90 mt-2"
              dangerouslySetInnerHTML={renderMarkdown(summary)}
            />
          ) : (
            <div className="h-32 flex flex-col items-center justify-center border-2 border-dashed rounded-lg border-muted-foreground/20 text-muted-foreground mt-2 bg-background/50">
              <Sparkles className="h-8 w-8 mb-3 opacity-40" />
              <p className="text-sm font-medium">Click generate to let AI analyze your portfolio</p>
              <p className="text-xs mt-1 opacity-70">Instantly summarizes key risks and actions</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
