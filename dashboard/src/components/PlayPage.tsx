import { useState } from "react";
import { readScenario, sampleTraces } from "@/api";
import { Button } from "@/components/ui/button";
import { useRule } from "@/queries";
import { Player } from "./Player";

export function PlayPage({ ruleId, index }: { ruleId: string; index: number }) {
  const { data: rule } = useRule(ruleId);
  const [sample, setSample] = useState(0);
  const item = rule && index >= 0 ? rule.scenarios[index] : undefined;
  const step = item ? readScenario(item.text).steps[0] : undefined;
  return (
    <div className="px-6 py-6">
      <h1 className="text-2xl font-semibold tracking-tight">Engine player</h1>
      <p className="mb-4 max-w-2xl text-muted-foreground">
        Watch an event travel through normalize, signature, matchers, label, context and cedar. Open
        a scenario's Play button on any rule page, or try a sample trace.
      </p>
      {step ? (
        <Player step={step} />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {sampleTraces.map((s, i) => (
              <Button
                key={s.name}
                variant={i === sample ? "default" : "outline"}
                onClick={() => setSample(i)}
              >
                {s.name}
              </Button>
            ))}
          </div>
          {sampleTraces[sample] && (
            <Player key={sampleTraces[sample].name} trace={sampleTraces[sample].trace} />
          )}
        </>
      )}
    </div>
  );
}
