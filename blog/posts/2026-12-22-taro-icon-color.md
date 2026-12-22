---
title: 小程序切到深色模式，图标怎么还是黑的？
date: 2026-12-22
tags: [Taro, SVG, React]
---

给父元素改了文字颜色，旁边的图标纹丝不动。顺着这个问题往下看，得先弄清楚 SVG 在哪里渲染。

<!-- more -->

在网页里写一个返回按钮，我习惯把图标和「返回」两个字放在一起，颜色写在外层。SVG 的描边用 `currentColor`，按钮禁用的时候改一次颜色就行了。

到了小程序里，这个习惯就有点麻烦。

## 中间隔了一张图片

在 [lucide-react-taro](https://github.com/louisyoungx/lucide-react-taro) 里，图标会被编码成 Data URL，交给 Taro 的 Image 组件。把中间步骤省掉，大概是这样的。

```tsx
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
  + '<path stroke="currentColor" d="M4 12h16" /></svg>'

<Image src={'data:image/svg+xml,' + encodeURIComponent(svg)} />
```

外层的文字颜色可以一路继承到 Image。到这里就停了。图片里的 path 在另一个文档里，取不到按钮的颜色，最后那条线还是黑的。浅色背景上看着挺正常，切到深色才发现少了个图标。

可以做个小实验。把上面的 `currentColor` 换成 `#ff3e98`，再改外层文字颜色。线一直是粉色的。这里的 `encodeURIComponent` 也很重要，否则颜色里的井号会被当成 URL 片段的开头。

## 把颜色传进去

按钮有普通、禁用、选中几种状态，我更愿意只算一次颜色，文字和图标各拿一份。

```tsx
import { View } from '@tarojs/components'
import { Heart } from 'lucide-react-taro'

function Favorite({ active, foreground }) {
  const color = active ? '#ff3e98' : foreground
  return (
    <View style={{ color }}>
      <Heart size={20} color={color} filled={active} />
      {active ? '已收藏' : '收藏'}
    </View>
  )
}
```

一屏里几十个图标都要传一遍也挺烦的。公共的前景色可以放进 `LucideTaroProvider` 的 `defaultColor`，收藏这种有自己状态的图标再单独传 `color`。

## 最容易漏测的那个状态

先点收藏，切换主题，再取消收藏。选中时图标一直是粉色，哪怕主题已经传错了也看不出来。取消的那一刻，图标应该回到**当前主题**的前景色。

如果只在两个主题下各截一张选中态的图，这个问题就漏过去了。
