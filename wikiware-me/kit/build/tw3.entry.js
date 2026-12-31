import postcss from 'postcss';
import tailwind from 'tailwindcss3';
export async function tailwind3(css, config, sources) {
  const content = sources.map(([raw, extension]) => ({ raw, extension }));
  const own = config.content && !Array.isArray(config.content) ? config.content : {};
  return (await postcss([tailwind({ ...config, purge: undefined, content: { ...own, files: content } })]).process(css, { from: undefined })).css;
}
