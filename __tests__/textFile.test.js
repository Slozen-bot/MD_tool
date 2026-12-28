/**
 * @jest-environment jsdom
 *
 * 纯文本文件（.txt / .text）支持测试
 * 通过加载真实 index.html 结构与 renderer.js，验证纯文本渲染、编辑与类型切换行为。
 */

const fs = require('fs')
const path = require('path')

const RENDERER_PATH = path.join(__dirname, '..', 'src', 'renderer', 'renderer.js')
const INDEX_PATH = path.join(__dirname, '..', 'src', 'renderer', 'index.html')

let api
let rendererTest

beforeAll(() => {
  const html = fs.readFileSync(INDEX_PATH, 'utf8')
  const bodyMatch = html.match(/<body>([\s\S]*?)<\/body>/)
  document.body.innerHTML = bodyMatch[1].replace(/<script[\s\S]*?<\/script>/g, '')

  api = {
    invoke: jest.fn(),
    getCurrentWindow: () => ({
      isMaximized: jest.fn().mockResolvedValue(false),
      minimize: jest.fn(),
      toggleMaximize: jest.fn(),
      close: jest.fn()
    })
  }
  window.__TAURI_API__ = api
  global.marked = { setOptions: jest.fn(), parse: (s) => s }
  global.hljs = { highlightAll: jest.fn(), getLanguage: jest.fn(() => false) }
  global.DOMPurify = { sanitize: (s) => s }

  const source = fs.readFileSync(RENDERER_PATH, 'utf8')
  const expose = `
    ;global.__rendererTest = {
      renderAll,
      getCurrentMarkdown,
      isPlainTextPath,
      isPlainTextTab,
      createPlainTextBlock,
      TabManager,
      updateFilePath
    }
  `
  // eslint-disable-next-line no-new-func
  new Function(source + expose)()
  rendererTest = global.__rendererTest
})

beforeEach(() => {
  jest.clearAllMocks()
})

describe('isPlainTextPath', () => {
  test('识别 .txt / .text（大小写不敏感）', () => {
    expect(rendererTest.isPlainTextPath('C:\\docs\\a.txt')).toBe(true)
    expect(rendererTest.isPlainTextPath('C:\\docs\\A.TXT')).toBe(true)
    expect(rendererTest.isPlainTextPath('/tmp/note.text')).toBe(true)
  })

  test('Markdown 与空路径不算纯文本', () => {
    expect(rendererTest.isPlainTextPath('C:\\docs\\a.md')).toBe(false)
    expect(rendererTest.isPlainTextPath('C:\\docs\\a.markdown')).toBe(false)
    expect(rendererTest.isPlainTextPath(null)).toBe(false)
  })
})

describe('纯文本渲染与编辑', () => {
  test('.txt 文件按纯文本原样渲染，不做 Markdown 解析', () => {
    window.currentFilePath = 'C:\\docs\\note.txt'
    const text = '第一行\n\n# 不是标题\n  缩进保留'

    rendererTest.renderAll(text)

    const container = document.getElementById('wysiwyg-editor')
    const blocks = container.querySelectorAll('.wysiwyg-block')
    expect(blocks.length).toBe(1)
    expect(blocks[0].classList.contains('plain-text-block')).toBe(true)
    expect(blocks[0].textContent).toBe(text)
    expect(container.innerHTML).not.toContain('<h1')
    expect(rendererTest.getCurrentMarkdown()).toBe(text)
  })

  test('纯文本块点击进入编辑，失焦后保留原始换行', () => {
    window.currentFilePath = 'C:\\docs\\note.txt'
    rendererTest.renderAll('初始内容')

    const container = document.getElementById('wysiwyg-editor')
    const block = container.querySelector('.wysiwyg-block')
    block.dispatchEvent(new MouseEvent('click', { bubbles: true }))

    const textarea = container.querySelector('.wysiwyg-edit')
    expect(textarea).not.toBeNull()
    expect(textarea.value).toBe('初始内容')

    textarea.value = '第一行\n第二行\n\n第三段'
    textarea.dispatchEvent(new Event('blur'))

    const newBlock = container.querySelector('.wysiwyg-block')
    expect(newBlock.classList.contains('plain-text-block')).toBe(true)
    expect(newBlock.textContent).toBe('第一行\n第二行\n\n第三段')
    expect(rendererTest.getCurrentMarkdown()).toBe('第一行\n第二行\n\n第三段')
  })

  test('另存为 .txt 后编辑区切换为纯文本模式', async () => {
    window.currentFilePath = 'C:\\docs\\note.md'
    rendererTest.renderAll('# 标题\n\n正文')

    api.invoke.mockResolvedValue({ success: true, filePath: 'C:\\docs\\note.txt', error: null })
    document.getElementById('menu-save-as').click()
    await new Promise(resolve => setTimeout(resolve, 0))

    const container = document.getElementById('wysiwyg-editor')
    const blocks = container.querySelectorAll('.wysiwyg-block')
    expect(blocks.length).toBe(1)
    expect(blocks[0].classList.contains('plain-text-block')).toBe(true)
    expect(blocks[0].textContent).toBe('# 标题\n\n正文')
    expect(window.currentFilePath).toBe('C:\\docs\\note.txt')
  })
})
