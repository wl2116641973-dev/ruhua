# 吉维尼与圣雷米树木素材

项目使用 [Daniel Greenheck 的 EZ Tree](https://github.com/dgreenheck/ez-tree) 和 [npm 1.1.0](https://www.npmjs.com/package/@dgreenheck/ez-tree/v/1.1.0)。生成器、预设和 oak.png、ash.png、aspen.png 的许可见随包保留的 [MIT 许可](LICENSE.txt)。

树皮来自该版本 src/lib/assets/bark/README.md 列出的原始来源，按 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 分发。

- oak.jpg 来自 Poly Haven 的 [Bark Brown 02](https://polyhaven.com/a/bark_brown_02)。
- willow.jpg 来自 Poly Haven 的 [Bark Willow 02](https://polyhaven.com/a/bark_willow_02)。
- birch.jpg 来自 TextureCan 的 [Birch Tree Bark](https://www.texturecan.com/details/221/)。

可核对 [Poly Haven 许可](https://polyhaven.com/license) 和 [TextureCan 许可](https://www.texturecan.com/terms/)。上述六张图均原样取自 npm 包，只修改了文件名。来源链接仅供阅读，渲染器只读取本地文件。

在项目根目录执行 `node scripts/bake-forest.mjs` 可通过锁定的开发依赖重建模型数据和贴图。生成器使用 Oak Medium、Aspen Large、Ash Medium 和 Oak Small 预设。垂柳沿用白蜡树的分枝，在末级枝调整向地性，海棠使用低矮的栎树分枝和粉色花簇着色。

《星月夜》使用相同的离线模型。梯田银橄榄使用 Oak Small 的低分枝树形和 ash.png 叶簇，白蜡、夏栎、银杨各用对应预设。树皮复用 oak.jpg。火焰柏保留独立造型。
