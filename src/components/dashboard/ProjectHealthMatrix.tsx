import { ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine, Cell } from "recharts";
import { Target } from "lucide-react";
import { useTheme } from "@/hooks/use-theme";

type MatrixData = {
  id: string;
  name: string;
  spi: number;
  cpi: number;
  budget: number;
};

export function ProjectHealthMatrix({ projects }: { projects: MatrixData[] }) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  // Determine dot color based on quadrant
  const getDotColor = (spi: number, cpi: number) => {
    if (spi >= 1 && cpi >= 1) return "#22c55e"; // Green (Top Right: Fast & Cheap)
    if (spi < 1 && cpi < 1) return "#ef4444"; // Red (Bottom Left: Slow & Expensive)
    return "#f59e0b"; // Amber (Mixed)
  };

  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div className="bg-background border rounded-lg p-3 shadow-md max-w-[200px]">
          <p className="font-semibold text-sm line-clamp-2">{data.name}</p>
          <div className="mt-2 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">SPI:</span>
              <span className={data.spi < 1 ? "text-destructive font-medium" : "text-success font-medium"}>
                {data.spi.toFixed(2)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">CPI:</span>
              <span className={data.cpi < 1 ? "text-destructive font-medium" : "text-success font-medium"}>
                {data.cpi.toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <div className="p-4 border-b flex items-center gap-2">
        <Target className="h-5 w-5 text-muted-foreground" />
        <h3 className="font-medium">Project Health Matrix</h3>
      </div>
      <div className="p-4 h-[350px]">
        {projects.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
            No active projects to plot.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis 
                type="number" 
                dataKey="spi" 
                name="SPI" 
                domain={[0, Math.max(1.5, ...projects.map(p => p.spi))]} 
                tick={{ fontSize: 12 }}
                tickFormatter={(val) => val.toFixed(1)}
                label={{ value: 'Schedule (SPI)', position: 'insideBottom', offset: -15, fontSize: 12, fill: "currentColor", opacity: 0.7 }}
              />
              <YAxis 
                type="number" 
                dataKey="cpi" 
                name="CPI" 
                domain={[0, Math.max(1.5, ...projects.map(p => p.cpi))]} 
                tick={{ fontSize: 12 }}
                tickFormatter={(val) => val.toFixed(1)}
                label={{ value: 'Cost (CPI)', angle: -90, position: 'insideLeft', offset: 15, fontSize: 12, fill: "currentColor", opacity: 0.7 }}
              />
              <Tooltip content={<CustomTooltip />} cursor={{ strokeDasharray: '3 3' }} />
              
              {/* Reference lines crossing at 1.0, 1.0 */}
              <ReferenceLine y={1} stroke={isDark ? "#555" : "#ccc"} strokeWidth={2} />
              <ReferenceLine x={1} stroke={isDark ? "#555" : "#ccc"} strokeWidth={2} />
              
              <Scatter name="Projects" data={projects}>
                {projects.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={getDotColor(entry.spi, entry.cpi)} />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="px-4 pb-4 flex items-center justify-between text-[10px] text-muted-foreground">
        <div className="flex gap-3">
          <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-red-500" /> Danger</span>
          <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-amber-500" /> Warning</span>
          <span className="flex items-center gap-1"><div className="w-2 h-2 rounded-full bg-green-500" /> Healthy</span>
        </div>
        <div>Values &gt; 1.0 are good</div>
      </div>
    </div>
  );
}
