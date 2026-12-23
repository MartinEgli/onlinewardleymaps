# OnlineWardleyMaps

[![Mentioned in Awesome Wardley Maps](https://awesome.re/mentioned-badge-flat.svg)](https://github.com/wardley-maps-community/awesome-wardley-maps#apps)

The source code that runs www.OnlineWardleyMaps.com.

Also available as a standalone Visual Studio Extension - [vscode-wardley-maps](https://github.com/damonsk/vscode-wardley-maps).

Developed by [Damon Skelhorn](https://www.linkedin.com/in/skels/).

Wardley Mapping courtesy of Simon Wardley, CC BY-SA 4.0. To learn more, see [Simon's book](https://medium.com/wardleymaps/on-being-lost-2ef5f05eb1ec).

## Running locally

Dependancies for running locally. NodeJS and Yarn.

    npm install yarn -g

Install dependencies

    yarn install

Commands:

To run locally, develop/edit. Open web browser @ http://localhost:3000

     yarn start

To create minified scripts/styling.

    yarn build

To run all tests.

    yarn test

To measure test coverage, including untested runtime source files:

    yarn test:coverage

The report includes statements, branches, functions and lines. See `coverage/coverage-summary.json` and `coverage/index.html` for details. Coverage includes `src/` JavaScript and TypeScript runtime code; test files, test helpers, declaration files, setup and development scripts are excluded. Generated coverage files are ignored by Git. Establish a full-suite baseline before setting regression thresholds. Coverage is not a substitute for behavioural and visual tests.

The Frontend test coverage workflow runs against the exact pull-request head (or dispatch SHA) and archives reports for seven days. The legacy golden expectation updater is excluded from ordinary test discovery until issue #77 relocates it; the golden comparison tests still execute. No coverage threshold is enforced yet.

Independent baseline on origin/main 71f2aad plus this coverage configuration (Windows, Node 24.18.0, npm): 135/135 suites, 1,798 passed and 2 skipped. Statements 57.64% (5969/10354), branches 54.16% (3735/6895), functions 53.56% (1165/2175), lines 58.09% (5767/9926). All 17 tracked golden fixture SHA-256 values were unchanged.

To create package for use in [vscode-wardley-maps](https://github.com/damonsk/vscode-wardley-maps).

    yarn package
