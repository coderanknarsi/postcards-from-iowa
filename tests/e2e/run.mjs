import { runPhase1Suite } from './phase1-victory.mjs';
import { runPhase2AuthAudit } from './phase2-auth.mjs';
import { runPhase3CompetitiveTimingTest, runPhase3ProductionBillingTest } from './phase3-billing-timing.mjs';
import { runPhase4PacingSuite } from './phase4-pacing.mjs';
import { runPhase5VisualA11ySuite } from './phase5-visual-a11y.mjs';
import { runPhase6WeeklyCommunitySuite } from './phase6-weekly-community.mjs';
import { runPhase7MechanicsAndResumeSuite } from './phase7-mechanics-resume.mjs';

const args = process.argv.slice(2);
const scenarioArg = args.find((a) => a.startsWith('--scenario='));
const scenariosArg = args.find((a) => a.startsWith('--scenarios='));
const modeArg = args.find((a) => a.startsWith('--mode='));
const suiteArg = args.find((a) => a.startsWith('--suite='));

const onlyScenario = scenarioArg ? Number(scenarioArg.split('=')[1]) : null;
const scenarios = scenariosArg
  ? scenariosArg
      .split('=')[1]
      .split(',')
      .map((n) => Number(n.trim()))
      .filter((n) => Number.isFinite(n))
  : null;
const mode = modeArg ? modeArg.split('=')[1] : 'dev';
const suite = suiteArg ? suiteArg.split('=')[1] : onlyScenario || scenarios ? 'phase1' : 'all';

async function main() {
  const modes = mode === 'both' ? ['dev', 'preview'] : [mode];
  for (const m of modes) {
    if (suite === 'all' || suite === 'phase2') {
      await runPhase2AuthAudit({ mode: m, baselineReportOnly: false });
    }
    if (suite === 'all' || suite === 'phase3') {
      if (m === 'preview') {
        await runPhase3ProductionBillingTest();
      } else {
        await runPhase3CompetitiveTimingTest({ mode: m });
      }
    }
    if (suite === 'all' || suite === 'phase4') {
      await runPhase4PacingSuite({ mode: m });
    }
    if (suite === 'all' || suite === 'phase5') {
      await runPhase5VisualA11ySuite({ mode: m });
    }
    if (suite === 'all' || suite === 'phase6') {
      await runPhase6WeeklyCommunitySuite({ mode: m });
    }
    if (suite === 'all' || suite === 'phase7') {
      await runPhase7MechanicsAndResumeSuite({ mode: m });
    }
    if (suite === 'all' || suite === 'phase1') {
      await runPhase1Suite({ mode: m, onlyScenario, scenarios });
    }
  }
  console.log('\nAll requested browser E2E scenarios passed.');
}

main().catch((err) => {
  console.error('\nBrowser E2E test suite failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
