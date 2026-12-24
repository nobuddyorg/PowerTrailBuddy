import { configDefaults, mergeConfig } from 'vitest/config';
import {
  BaseSequencer,
  type TestSpecification,
  type VitestPluginContext,
} from 'vitest/node';

import baseConfig from './vitest.config.mts';

// Stryker filters tests by their space-joined suite path; Vitest 5 matches names joined by ' > ', so every filtered mutant run ran nothing.
const strykerTestNameSeparator = {
  name: 'stryker-test-name-separator',
  configureVitest({ project }: VitestPluginContext) {
    let pattern = project.config.testNamePattern;
    Object.defineProperty(project.config, 'testNamePattern', {
      get: () => pattern,
      set: (value: RegExp | undefined) => {
        pattern =
          value &&
          new RegExp(value.source.replaceAll(' ', '(?: | > )'), value.flags);
      },
      configurable: true,
      enumerable: true,
    });
  },
};

// The file that caught the last mutant first, as Vitest does; then the quick ones, where Vitest starts the long: a run ends at its first failing test.
class QuickFilesFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    const longFirst = await super.sort(files);
    const failedLast = (file: TestSpecification) =>
      this.ctx.cache.getTestSpecificationResult(file)?.failed === true;
    return [
      ...longFirst.filter(failedLast),
      ...longFirst.filter((file) => !failedLast(file)).reverse(),
    ];
  }
}

export default mergeConfig(baseConfig, {
  plugins: [strykerTestNameSeparator],
  test: {
    // Wall-clock bounds measure the uninstrumented code; under Stryker they fail its first run and kill no mutant.
    exclude: [...configDefaults.exclude, 'src/**/*.performance.test.ts'],
    // The default 5 s is for uninstrumented code too: on a slow runner a property test overran it, and no mutant was tried.
    testTimeout: 15_000,
    sequence: { sequencer: QuickFilesFirst },
    // Vitest auto-adds its `github-actions` reporter under GITHUB_ACTIONS; a killed mutant is an expected failure, not an annotation.
    reporters: ['dot'],
  },
});
