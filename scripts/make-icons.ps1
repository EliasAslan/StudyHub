Add-Type -AssemblyName System.Drawing

$repoRoot    = Split-Path $PSScriptRoot -Parent
$publicIcons = Join-Path $repoRoot 'public\icons'
$tauriIcons  = Join-Path $repoRoot 'desktop\companion\src-tauri\icons'
$docsImages  = Join-Path $repoRoot 'docs\images'
$androidOut  = Join-Path $repoRoot 'assets\icons\android'
$macosOut    = Join-Path $repoRoot 'assets\icons\macos'

New-Item -ItemType Directory -Force -Path $publicIcons, $tauriIcons, $docsImages, $androidOut, $macosOut | Out-Null

function New-SquirclePath {
  param(
    [single]$X,
    [single]$Y,
    [single]$W,
    [single]$H,
    [single]$R
  )
  # Smooth continuous rounded-square (superellipse approximation via Bezier corners)
  $k = [single]($R * 0.5522847)
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $p.AddLine(($X + $R), $Y, ($X + $W - $R), $Y)
  $p.AddBezier(($X + $W - $R), $Y, ($X + $W - $R + $k), $Y, ($X + $W), ($Y + $R - $k), ($X + $W), ($Y + $R))
  $p.AddLine(($X + $W), ($Y + $R), ($X + $W), ($Y + $H - $R))
  $p.AddBezier(($X + $W), ($Y + $H - $R), ($X + $W), ($Y + $H - $R + $k), ($X + $W - $R + $k), ($Y + $H), ($X + $W - $R), ($Y + $H))
  $p.AddLine(($X + $W - $R), ($Y + $H), ($X + $R), ($Y + $H))
  $p.AddBezier(($X + $R), ($Y + $H), ($X + $R - $k), ($Y + $H), $X, ($Y + $H - $R + $k), $X, ($Y + $H - $R))
  $p.AddLine($X, ($Y + $R), $X, ($Y + $R))
  $p.AddLine($X, ($Y + $H - $R), $X, ($Y + $R))
  $p.AddBezier($X, ($Y + $R), $X, ($Y + $R - $k), ($X + $R - $k), $Y, ($X + $R), $Y)
  $p.CloseFigure()
  return $p
}

function Draw-GradCapMark {
  param(
    [System.Drawing.Graphics]$G,
    [single]$Size,
    [single]$Scale = 1.0,
    [single]$OffsetY = 16.0
  )

  # Map 1024-unit design space around center (512, 512)
  $s = [single](($Size / 1024.0) * $Scale)
  $cx = [single]($Size / 2.0)
  $cy = [single]($Size / 2.0)

  function Pt([single]$x, [single]$y) {
    return New-Object System.Drawing.PointF(
      ($cx + (($x - 512.0) * $s)),
      ($cy + (($y - 512.0 + $OffsetY) * $s))
    )
  }

  # 1. Cap skull base (warm stone crown cleanly separated beneath the mortarboard)
  $basePath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $basePath.AddLine((Pt 328 536), (Pt 328 634))
  $basePath.AddBezier((Pt 328 634), (Pt 328 684), (Pt 410 718), (Pt 512 718))
  $basePath.AddBezier((Pt 512 718), (Pt 614 718), (Pt 696 684), (Pt 696 634))
  $basePath.AddLine((Pt 696 634), (Pt 696 536))
  $basePath.AddLine((Pt 696 536), (Pt 530 612))
  $basePath.AddBezier((Pt 530 612), (Pt 518 618), (Pt 506 618), (Pt 494 612))
  $basePath.CloseFigure()

  $baseBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (Pt 0 536), (Pt 0 720),
    [System.Drawing.ColorTranslator]::FromHtml('#dcd9d1'),
    [System.Drawing.ColorTranslator]::FromHtml('#c7c3ba')
  )
  $G.FillPath($baseBrush, $basePath)
  $baseBrush.Dispose()
  $basePath.Dispose()

  # 2. Top mortarboard diamond (crisp softly-rounded corners)
  $topPath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $topPath.AddBezier((Pt 496 292), (Pt 506 287), (Pt 518 287), (Pt 528 292))
  $topPath.AddLine((Pt 528 292), (Pt 802 418))
  $topPath.AddBezier((Pt 802 418), (Pt 819 426), (Pt 819 450), (Pt 802 458))
  $topPath.AddLine((Pt 802 458), (Pt 528 584))
  $topPath.AddBezier((Pt 528 584), (Pt 518 589), (Pt 506 589), (Pt 496 584))
  $topPath.AddLine((Pt 496 584), (Pt 222 458))
  $topPath.AddBezier((Pt 222 458), (Pt 205 450), (Pt 205 426), (Pt 222 418))
  $topPath.CloseFigure()

  $topBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (Pt 0 286), (Pt 0 590),
    [System.Drawing.ColorTranslator]::FromHtml('#fcfbf8'),
    [System.Drawing.ColorTranslator]::FromHtml('#eceae3')
  )
  $G.FillPath($topBrush, $topPath)
  $topBrush.Dispose()
  $topPath.Dispose()

  # 3. Study Hub Indigo tassel cord & button (#6366f1 -> #4f46e5)
  $cordPath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $cordPath.AddLine((Pt 512 438), (Pt 734 438))
  $cordPath.AddBezier((Pt 734 438), (Pt 758 438), (Pt 766 450), (Pt 766 474))
  $cordPath.AddLine((Pt 766 474), (Pt 766 590))

  $indigoTop = [System.Drawing.ColorTranslator]::FromHtml('#6366f1')
  $indigoBot = [System.Drawing.ColorTranslator]::FromHtml('#4f46e5')

  $cordBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (Pt 500 430), (Pt 780 610),
    $indigoTop, $indigoBot
  )
  $cordPen = New-Object System.Drawing.Pen($cordBrush, [single](18.0 * $s))
  $cordPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $cordPen.EndCap   = [System.Drawing.Drawing2D.LineCap]::Round
  $cordPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $G.DrawPath($cordPen, $cordPath)
  $cordPen.Dispose()
  $cordBrush.Dispose()
  $cordPath.Dispose()

  # Center button
  $btnBrush = New-Object System.Drawing.SolidBrush($indigoTop)
  $bSize = [single](42.0 * $s)
  $bc = Pt 512 438
  $G.FillEllipse($btnBrush, ($bc.X - ($bSize / 2.0)), ($bc.Y - ($bSize / 2.0)), $bSize, $bSize)
  $btnBrush.Dispose()

  # 4. Tassel bell
  $tasselPath = New-Object System.Drawing.Drawing2D.GraphicsPath
  $tasselPath.AddBezier((Pt 747 582), (Pt 747 568), (Pt 756 560), (Pt 766 560))
  $tasselPath.AddBezier((Pt 766 560), (Pt 776 560), (Pt 785 568), (Pt 785 582))
  $tasselPath.AddLine((Pt 785 582), (Pt 796 662))
  $tasselPath.AddBezier((Pt 796 662), (Pt 798 674), (Pt 789 682), (Pt 777 682))
  $tasselPath.AddLine((Pt 777 682), (Pt 755 682))
  $tasselPath.AddBezier((Pt 755 682), (Pt 743 682), (Pt 734 674), (Pt 736 662))
  $tasselPath.CloseFigure()

  $tasselBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (Pt 740 560), (Pt 790 682),
    $indigoTop, $indigoBot
  )
  $G.FillPath($tasselBrush, $tasselPath)
  $tasselBrush.Dispose()
  $tasselPath.Dispose()
}

function New-FullBleedIcon {
  param(
    [int]$Size,
    [string]$Path,
    [single]$Scale = 1.0
  )
  $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode      = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode  = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode    = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

  $rect = New-Object System.Drawing.RectangleF(0, 0, $Size, $Size)
  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.PointF(0, 0)),
    (New-Object System.Drawing.PointF(0, $Size)),
    [System.Drawing.ColorTranslator]::FromHtml('#21211f'),
    [System.Drawing.ColorTranslator]::FromHtml('#141412')
  )
  $g.FillRectangle($bgBrush, $rect)
  $bgBrush.Dispose()

  Draw-GradCapMark -G $g -Size $Size -Scale $Scale
  $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
}

function New-SquircleIcon {
  param(
    [int]$Size,
    [string]$Path,
    [single]$BodyRatio = 0.805,
    [single]$CornerRatio = 0.225,
    [single]$MarkScale = 0.88,
    [bool]$WithShadow = $true
  )
  $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.SmoothingMode      = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode  = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode    = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

  $body = [single]($Size * $BodyRatio)
  $x = [single](($Size - $body) / 2.0)
  $y = [single](($Size - $body) / 2.0)
  $r = [single]($body * $CornerRatio)

  # Subtle layered soft shadow (Apple macOS Dock style)
  if ($WithShadow -and $Size -ge 32) {
    $layers = 16
    for ($i = $layers; $i -ge 1; $i--) {
      $spread = [single]($i * ($Size * 0.0020))
      $dropY  = [single]($Size * 0.012 + ($i * $Size * 0.0014))
      $alpha  = [int][Math]::Max(1, (10 - ($i * 0.55)))
      $shPath = New-SquirclePath -X ($x - $spread) -Y ($y - ($spread * 0.25) + $dropY) -W ($body + (2 * $spread)) -H ($body + ($spread * 1.25)) -R ($r + $spread)
      $shBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb($alpha, 0, 0, 0))
      $g.FillPath($shBrush, $shPath)
      $shBrush.Dispose()
      $shPath.Dispose()
    }
  }

  # Main squircle body
  $bodyPath = New-SquirclePath -X $x -Y $y -W $body -H $body -R $r
  $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    (New-Object System.Drawing.PointF(0, $y)),
    (New-Object System.Drawing.PointF(0, ($y + $body))),
    [System.Drawing.ColorTranslator]::FromHtml('#252522'),
    [System.Drawing.ColorTranslator]::FromHtml('#141412')
  )
  $g.FillPath($bgBrush, $bodyPath)
  $bgBrush.Dispose()

  # Delicate inner rim highlight (crisp Apple craft)
  $rimPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(26, 255, 255, 255), [single][Math]::Max(1.0, ($Size * 0.0028)))
  $g.DrawPath($rimPen, $bodyPath)
  $rimPen.Dispose()
  $bodyPath.Dispose()

  Draw-GradCapMark -G $g -Size $Size -Scale $MarkScale
  $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
}

function Save-MultiSizeIco {
  param(
    [int[]]$Sizes,
    [string]$OutPath
  )
  $pngStreams = @()
  foreach ($sz in $Sizes) {
    $tmp = [System.IO.Path]::GetTempFileName()
    New-SquircleIcon -Size $sz -Path $tmp -BodyRatio 0.90 -MarkScale 0.96 -WithShadow ($sz -ge 48)
    $bytes = [System.IO.File]::ReadAllBytes($tmp)
    Remove-Item $tmp -Force
    $pngStreams += ,@($sz, $bytes)
  }

  $fs = [System.IO.File]::Open($OutPath, [System.IO.FileMode]::Create)
  $bw = New-Object System.IO.BinaryWriter($fs)
  # ICONDIR header
  $bw.Write([uint16]0) # reserved
  $bw.Write([uint16]1) # type: icon
  $bw.Write([uint16]$pngStreams.Count)

  $offset = 6 + (16 * $pngStreams.Count)
  foreach ($item in $pngStreams) {
    $sz = $item[0]
    $bytes = $item[1]
    $wByte = if ($sz -ge 256) { [byte]0 } else { [byte]$sz }
    $bw.Write($wByte)
    $bw.Write($wByte)
    $bw.Write([byte]0) # colors
    $bw.Write([byte]0) # reserved
    $bw.Write([uint16]1) # planes
    $bw.Write([uint16]32) # bpp
    $bw.Write([uint32]$bytes.Length)
    $bw.Write([uint32]$offset)
    $offset += $bytes.Length
  }

  foreach ($item in $pngStreams) {
    $bw.Write($item[1])
  }
  $bw.Close()
  $fs.Close()
}

# 1. Website & PWA icons
New-FullBleedIcon -Size 192 -Path (Join-Path $publicIcons 'icon-192.png') -Scale 1.0
New-FullBleedIcon -Size 512 -Path (Join-Path $publicIcons 'icon-512.png') -Scale 1.0
New-FullBleedIcon -Size 512 -Path (Join-Path $publicIcons 'icon-maskable-512.png') -Scale 0.78
New-FullBleedIcon -Size 180 -Path (Join-Path $publicIcons 'apple-touch-icon.png') -Scale 0.96

# 2. README logo (rounded squircle)
New-SquircleIcon -Size 256 -Path (Join-Path $docsImages 'logo.png') -BodyRatio 0.92 -MarkScale 0.96 -WithShadow $false

# 3. Windows / Tauri companion app icons
New-SquircleIcon -Size 32  -Path (Join-Path $tauriIcons '32x32.png') -BodyRatio 0.92 -MarkScale 0.98 -WithShadow $false
New-SquircleIcon -Size 64  -Path (Join-Path $tauriIcons '64x64.png') -BodyRatio 0.92 -MarkScale 0.98 -WithShadow $false
New-SquircleIcon -Size 128 -Path (Join-Path $tauriIcons '128x128.png') -BodyRatio 0.90 -MarkScale 0.96 -WithShadow $true
New-SquircleIcon -Size 256 -Path (Join-Path $tauriIcons '128x128@2x.png') -BodyRatio 0.90 -MarkScale 0.96 -WithShadow $true
New-SquircleIcon -Size 512 -Path (Join-Path $tauriIcons 'icon.png') -BodyRatio 0.90 -MarkScale 0.96 -WithShadow $true
Save-MultiSizeIco -Sizes @(16, 24, 32, 48, 64, 128, 256) -OutPath (Join-Path $tauriIcons 'icon.ico')

# 4. Android adaptive-ready icon set
New-FullBleedIcon -Size 1024 -Path (Join-Path $androidOut 'android-icon-1024.png') -Scale 0.88
New-FullBleedIcon -Size 512  -Path (Join-Path $androidOut 'playstore-512.png') -Scale 0.88
New-FullBleedIcon -Size 192  -Path (Join-Path $androidOut 'mipmap-xxxhdpi-192.png') -Scale 0.88
New-FullBleedIcon -Size 144  -Path (Join-Path $androidOut 'mipmap-xxhdpi-144.png') -Scale 0.88
New-FullBleedIcon -Size 96   -Path (Join-Path $androidOut 'mipmap-xhdpi-96.png') -Scale 0.88
New-FullBleedIcon -Size 72   -Path (Join-Path $androidOut 'mipmap-hdpi-72.png') -Scale 0.88
New-FullBleedIcon -Size 48   -Path (Join-Path $androidOut 'mipmap-mdpi-48.png') -Scale 0.88

# 5. macOS transparent squircle iconset
foreach ($entry in @(
  @{ Name = 'macos-icon-1024.png'; Size = 1024 },
  @{ Name = 'icon_512x512@2x.png'; Size = 1024 },
  @{ Name = 'icon_512x512.png';    Size = 512 },
  @{ Name = 'icon_256x256@2x.png'; Size = 512 },
  @{ Name = 'icon_256x256.png';    Size = 256 },
  @{ Name = 'icon_128x128@2x.png'; Size = 256 },
  @{ Name = 'icon_128x128.png';    Size = 128 },
  @{ Name = 'icon_32x32@2x.png';   Size = 64 },
  @{ Name = 'icon_32x32.png';      Size = 32 },
  @{ Name = 'icon_16x16@2x.png';   Size = 32 },
  @{ Name = 'icon_16x16.png';      Size = 16 }
)) {
  New-SquircleIcon -Size $entry.Size -Path (Join-Path $macosOut $entry.Name) -BodyRatio 0.805 -MarkScale 0.88 -WithShadow $true
}

Write-Output 'Done generating all Study Hub icons.'
