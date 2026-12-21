---
name: ais-anomaly-detector
description: Cross-reference AIS dark periods against Sentinel-1 SAR detections.
---
# AIS Anomaly Detector
1. Load `dark_fleet_anomalies.csv` and `hormuz_sentinel1_sar_pass.json`.
2. Filter gaps > 6 hours within TSS corridors.
