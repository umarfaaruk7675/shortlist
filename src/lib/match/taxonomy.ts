/**
 * Skill taxonomy.
 *
 * Why this exists: ATS keyword search is mostly literal. A resume that says
 * "Selenium WebDriver" can miss a filter looking for "Selenium", and one that
 * says "CI/CD" can miss "continuous integration". So we keep a canonical form
 * plus the surface variants, and when we tailor we emit the variant the job
 * description itself used.
 *
 * `canonical` is our internal key. `variants` are accepted spellings found in
 * either document. `emitAs` is omitted because the correct output is always
 * "whatever the JD wrote" — see keywords.ts.
 */

export interface SkillEntry {
  canonical: string;
  variants: string[];
  /** Broad grouping, used to explain a score to the user. */
  family:
    | 'language'
    | 'framework'
    | 'testing'
    | 'cloud'
    | 'data'
    | 'ai'
    | 'devops'
    | 'database'
    | 'practice'
    | 'tool'
    | 'soft';
}

export const SKILLS: SkillEntry[] = [
  // languages
  { canonical: 'javascript', variants: ['javascript', 'js', 'ecmascript'], family: 'language' },
  { canonical: 'typescript', variants: ['typescript', 'ts'], family: 'language' },
  { canonical: 'python', variants: ['python', 'python3'], family: 'language' },
  { canonical: 'java', variants: ['java', 'core java', 'java se'], family: 'language' },
  { canonical: 'c#', variants: ['c#', 'csharp', 'c sharp'], family: 'language' },
  { canonical: '.net', variants: ['.net', 'dotnet', '.net core', 'asp.net'], family: 'framework' },
  { canonical: 'sql', variants: ['sql', 'ansi sql'], family: 'language' },
  { canonical: 'go', variants: ['golang', 'go lang'], family: 'language' },
  { canonical: 'ruby', variants: ['ruby'], family: 'language' },
  { canonical: 'bash', variants: ['bash', 'shell scripting', 'shell script'], family: 'language' },

  // test automation — the densest area for QA roles
  { canonical: 'selenium', variants: ['selenium', 'selenium webdriver'], family: 'testing' },
  { canonical: 'playwright', variants: ['playwright'], family: 'testing' },
  { canonical: 'cypress', variants: ['cypress', 'cypress.io'], family: 'testing' },
  { canonical: 'appium', variants: ['appium'], family: 'testing' },
  { canonical: 'testng', variants: ['testng', 'test ng'], family: 'testing' },
  { canonical: 'junit', variants: ['junit'], family: 'testing' },
  { canonical: 'pytest', variants: ['pytest', 'py.test'], family: 'testing' },
  { canonical: 'jest', variants: ['jest'], family: 'testing' },
  { canonical: 'mocha', variants: ['mocha'], family: 'testing' },
  { canonical: 'cucumber', variants: ['cucumber', 'gherkin'], family: 'testing' },
  { canonical: 'postman', variants: ['postman'], family: 'testing' },
  { canonical: 'rest assured', variants: ['rest assured', 'restassured'], family: 'testing' },
  { canonical: 'jmeter', variants: ['jmeter', 'apache jmeter'], family: 'testing' },
  { canonical: 'k6', variants: ['k6', 'grafana k6'], family: 'testing' },
  { canonical: 'api testing', variants: ['api testing', 'rest api testing', 'api automation', 'rest api test'], family: 'testing' },
  { canonical: 'manual testing', variants: ['manual testing', 'manual qa'], family: 'testing' },
  { canonical: 'regression testing', variants: ['regression testing', 'regression suite'], family: 'testing' },
  { canonical: 'test case design', variants: ['test case design', 'test case writing', 'test cases'], family: 'testing' },
  { canonical: 'test plan', variants: ['test plan', 'test strategy'], family: 'testing' },
  { canonical: 'defect tracking', variants: ['defect tracking', 'bug tracking', 'defect management'], family: 'testing' },
  { canonical: 'performance testing', variants: ['performance testing', 'load testing', 'stress testing'], family: 'testing' },
  { canonical: 'accessibility testing', variants: ['accessibility testing', 'a11y testing', 'wcag'], family: 'testing' },
  { canonical: 'page object model', variants: ['page object model', 'page objects'], family: 'testing' },

  // frameworks
  { canonical: 'react', variants: ['react', 'react.js', 'reactjs'], family: 'framework' },
  { canonical: 'next.js', variants: ['next.js', 'nextjs'], family: 'framework' },
  { canonical: 'node.js', variants: ['node.js', 'nodejs', 'node js'], family: 'framework' },
  { canonical: 'spring boot', variants: ['spring boot', 'springboot', 'spring framework'], family: 'framework' },
  { canonical: 'django', variants: ['django'], family: 'framework' },
  { canonical: 'fastapi', variants: ['fastapi'], family: 'framework' },
  { canonical: 'flask', variants: ['flask'], family: 'framework' },
  { canonical: 'vue', variants: ['vue', 'vue.js', 'vuejs'], family: 'framework' },
  { canonical: 'angular', variants: ['angular', 'angularjs'], family: 'framework' },
  { canonical: 'express', variants: ['express.js', 'expressjs'], family: 'framework' },
  { canonical: 'tailwind css', variants: ['tailwind css', 'tailwindcss', 'tailwind'], family: 'framework' },
  { canonical: 'react native', variants: ['react native'], family: 'framework' },
  { canonical: 'flutter', variants: ['flutter'], family: 'framework' },

  // cloud / devops
  // CRM and business platforms
  { canonical: 'salesforce', variants: ['salesforce', 'salesforce.com', 'sfdc'], family: 'framework' },
  { canonical: 'apex', variants: ['apex classes', 'apex triggers', 'salesforce apex', 'apex'], family: 'language' },
  { canonical: 'soql', variants: ['soql', 'sosl'], family: 'database' },
  { canonical: 'lightning web components', variants: ['lightning web components', 'lightning web component', 'lwc', 'salesforce lightning'], family: 'framework' },
  { canonical: 'visualforce', variants: ['visualforce'], family: 'framework' },
  { canonical: 'servicenow', variants: ['servicenow', 'service now'], family: 'framework' },

  { canonical: 'aws', variants: ['aws', 'amazon web services'], family: 'cloud' },
  { canonical: 'azure', variants: ['azure', 'microsoft azure'], family: 'cloud' },
  { canonical: 'gcp', variants: ['gcp', 'google cloud', 'google cloud platform'], family: 'cloud' },
  { canonical: 'docker', variants: ['docker', 'dockerfile', 'docker compose'], family: 'devops' },
  { canonical: 'kubernetes', variants: ['kubernetes', 'k8s'], family: 'devops' },
  { canonical: 'ci/cd', variants: ['ci/cd', 'cicd', 'ci cd', 'continuous integration', 'continuous delivery', 'continuous deployment'], family: 'devops' },
  { canonical: 'jenkins', variants: ['jenkins'], family: 'devops' },
  { canonical: 'github actions', variants: ['github actions', 'gh actions'], family: 'devops' },
  { canonical: 'gitlab ci', variants: ['gitlab ci', 'gitlab-ci'], family: 'devops' },
  { canonical: 'terraform', variants: ['terraform'], family: 'devops' },
  { canonical: 'git', variants: ['git'], family: 'tool' },

  // data
  { canonical: 'spark', variants: ['spark', 'apache spark', 'pyspark'], family: 'data' },
  { canonical: 'pandas', variants: ['pandas'], family: 'data' },
  { canonical: 'numpy', variants: ['numpy'], family: 'data' },
  { canonical: 'tableau', variants: ['tableau'], family: 'data' },
  { canonical: 'power bi', variants: ['power bi', 'powerbi'], family: 'data' },
  { canonical: 'airflow', variants: ['airflow', 'apache airflow'], family: 'data' },
  { canonical: 'etl', variants: ['etl', 'elt', 'etl pipeline', 'etl pipelines'], family: 'data' },
  { canonical: 'data pipelines', variants: ['data pipeline', 'data pipelines'], family: 'data' },
  { canonical: 'machine learning', variants: ['machine learning', 'ml'], family: 'data' },

  // AI / ML
  { canonical: 'deep learning', variants: ['deep learning', 'neural networks', 'neural network'], family: 'ai' },
  { canonical: 'pytorch', variants: ['pytorch', 'torch'], family: 'ai' },
  { canonical: 'tensorflow', variants: ['tensorflow'], family: 'ai' },
  { canonical: 'keras', variants: ['keras'], family: 'ai' },
  { canonical: 'scikit-learn', variants: ['scikit-learn', 'sklearn', 'scikit learn'], family: 'ai' },
  { canonical: 'nlp', variants: ['nlp', 'natural language processing'], family: 'ai' },
  { canonical: 'computer vision', variants: ['computer vision'], family: 'ai' },
  { canonical: 'opencv', variants: ['opencv'], family: 'ai' },
  { canonical: 'object detection', variants: ['object detection'], family: 'ai' },
  { canonical: 'yolo', variants: ['yolo', 'yolov5', 'yolov8', 'yolov11'], family: 'ai' },
  { canonical: 'llm', variants: ['llm', 'llms', 'large language model', 'large language models'], family: 'ai' },
  { canonical: 'generative ai', variants: ['generative ai', 'genai', 'gen ai'], family: 'ai' },
  { canonical: 'rag', variants: ['rag', 'retrieval augmented generation', 'retrieval-augmented generation'], family: 'ai' },
  { canonical: 'ai agents', variants: ['ai agents', 'llm agents', 'agentic', 'autonomous agents', 'multi-agent'], family: 'ai' },
  { canonical: 'prompt engineering', variants: ['prompt engineering', 'prompt design'], family: 'ai' },
  { canonical: 'langchain', variants: ['langchain'], family: 'ai' },
  { canonical: 'langgraph', variants: ['langgraph'], family: 'ai' },
  { canonical: 'llamaindex', variants: ['llamaindex', 'llama index'], family: 'ai' },
  { canonical: 'vector database', variants: ['vector database', 'vector databases', 'vector db', 'pinecone', 'weaviate', 'pgvector', 'faiss', 'chromadb', 'qdrant', 'milvus'], family: 'ai' },
  { canonical: 'fine-tuning', variants: ['fine-tuning', 'fine tuning', 'finetuning', 'lora'], family: 'ai' },
  { canonical: 'hugging face', variants: ['hugging face', 'huggingface'], family: 'ai' },
  { canonical: 'mlops', variants: ['mlops'], family: 'ai' },
  { canonical: 'mlflow', variants: ['mlflow'], family: 'ai' },
  { canonical: 'llm evaluation', variants: ['llm evaluation', 'llm evals'], family: 'ai' },
  { canonical: 'model evaluation', variants: ['model evaluation'], family: 'ai' },

  // databases
  { canonical: 'postgresql', variants: ['postgresql', 'postgres'], family: 'database' },
  { canonical: 'mysql', variants: ['mysql'], family: 'database' },
  { canonical: 'mongodb', variants: ['mongodb', 'mongo'], family: 'database' },
  { canonical: 'sql server', variants: ['sql server', 'mssql', 't-sql', 'tsql'], family: 'database' },
  { canonical: 'redis', variants: ['redis'], family: 'database' },
  { canonical: 'supabase', variants: ['supabase'], family: 'database' },
  { canonical: 'firebase', variants: ['firebase', 'firestore'], family: 'database' },
  { canonical: 'elasticsearch', variants: ['elasticsearch', 'opensearch'], family: 'database' },

  // practices / tools
  { canonical: 'agile', variants: ['agile', 'scrum'], family: 'practice' },
  { canonical: 'jira', variants: ['jira', 'atlassian jira'], family: 'tool' },
  { canonical: 'confluence', variants: ['confluence'], family: 'tool' },
  { canonical: 'rest api', variants: ['rest api', 'restful api', 'rest apis', 'restful'], family: 'practice' },
  { canonical: 'graphql', variants: ['graphql'], family: 'practice' },
  { canonical: 'microservices', variants: ['microservices', 'microservice architecture'], family: 'practice' },
  { canonical: 'tdd', variants: ['tdd', 'test driven development', 'test-driven development'], family: 'practice' },
  { canonical: 'code review', variants: ['code review', 'code reviews'], family: 'practice' },
  { canonical: 'gdpr', variants: ['gdpr', 'data protection regulation'], family: 'practice' },
  { canonical: 'feature flags', variants: ['feature flags', 'feature flag', 'feature toggles'], family: 'practice' },
  { canonical: 'multi-tenant', variants: ['multi-tenant', 'multitenant', 'multi-tenancy'], family: 'practice' },
  { canonical: 'system design', variants: ['system design'], family: 'practice' },
  { canonical: 'distributed systems', variants: ['distributed systems'], family: 'practice' },
  { canonical: 'linux', variants: ['linux'], family: 'devops' },
  { canonical: 'unix', variants: ['unix'], family: 'devops' },
];

/**
 * Resumes and job descriptions inflect the same word differently: a JD asks for
 * "API testing", a resume says "automated REST API tests". Treating those as
 * different skills produces a gap that is not real, and a real gap is the one
 * thing this system must never get wrong — it is what we show the user as a
 * reason to hold an application back. So we expand each variant into its
 * common surface forms.
 */
function morphs(variant: string): string[] {
  const out = new Set<string>([variant]);
  if (/\btesting\b/.test(variant)) {
    out.add(variant.replace(/\btesting\b/, 'test'));
    out.add(variant.replace(/\btesting\b/, 'tests'));
  }
  if (/\btest\b/.test(variant)) {
    out.add(variant.replace(/\btest\b/, 'tests'));
    out.add(variant.replace(/\btest\b/, 'testing'));
  }
  if (/\bapis?\b/.test(variant)) {
    out.add(variant.replace(/\bapis\b/, 'api'));
    out.add(variant.replace(/\bapi\b/, 'apis'));
  }
  if (/\bpipelines?\b/.test(variant)) {
    out.add(variant.replace(/\bpipelines\b/, 'pipeline'));
    out.add(variant.replace(/\bpipeline\b/, 'pipelines'));
  }
  return [...out];
}

/**
 * Skills a resume shows by naming a more specific one: someone who lists
 * OpenCV and YOLO has done computer vision. Used only to decide whether a job
 * requirement is met. It never adds a skill to the resume's own list, so
 * Shortliz still only claims skills written in the resume.
 */
export const IMPLIED_BY: Record<string, string[]> = {
  'computer vision': ['opencv', 'object detection', 'yolo'],
  'object detection': ['yolo'],
  'deep learning': ['pytorch', 'tensorflow', 'keras'],
  'machine learning': ['scikit-learn', 'deep learning', 'pytorch', 'tensorflow', 'keras', 'nlp', 'computer vision'],
  'data pipelines': ['etl', 'airflow', 'spark'],
  'llm': ['langchain', 'langgraph', 'llamaindex', 'rag', 'fine-tuning', 'llm evaluation'],
  'generative ai': ['llm', 'rag', 'langchain'],
  'langchain': ['langgraph'],
  'model evaluation': ['llm evaluation'],
  'mlops': ['mlflow'],
  'system design': ['distributed systems'],
  'javascript': ['typescript', 'react', 'node.js', 'next.js', 'vue', 'angular'],
  'react': ['next.js', 'react native'],
  'node.js': ['express'],
  'sql': ['postgresql', 'mysql', 'sql server'],
};

/** variant -> canonical, built once. Longest variants first so "selenium webdriver" wins over "selenium". */
export const VARIANT_INDEX: Array<{ variant: string; canonical: string; family: SkillEntry['family'] }> =
  Array.from(
    new Map(
      SKILLS.flatMap((s) =>
        s.variants.flatMap(morphs).map((v) => [`${v}::${s.canonical}`, { variant: v, canonical: s.canonical, family: s.family }] as const)
      )
    ).values()
  ).sort((a, b) => b.variant.length - a.variant.length);

export const CANONICAL_INDEX = new Map(SKILLS.map((s) => [s.canonical, s]));
