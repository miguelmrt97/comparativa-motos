# Comparativa Motos A2 (ErgoMoto)

Web comparativa dinámica e interactiva de **postura de conducción y ergonomía** para motos aptas para el **carnet A2** (nativas y limitables a 35 kW), con estatura y entrepierna ajustables en tiempo real.

## Motos incluidas (22 candidatas)
- **Estética R (13):** Zontes 703RR Roja, Honda CBR500R, Kawasaki Ninja 650, Suzuki GSX-8R, CFMoto 450SR, KTM RC 390 (2023), Honda CBR500R Four, Yamaha YZF-R7, Kawasaki Ninja 500, CFMoto 675SR-R, MITT 775R, Honda CBR650R, Kawasaki ER-6f ABS.
- **Naked (9):** Zontes 703R Roja, Yamaha MT-07, KTM 790 Duke (2024), Suzuki GSX-8S (2023+), Kawasaki Z400, Honda CB650R, KTM 390 Duke, CFMoto 650NK, CFMoto 450NK.

## Funcionalidades
- **Simulador biomecánico SVG sobre fotos laterales reales:** calcula en tiempo real la inclinación del torso (°), extensión cervical/cuello (°), carga en muñecas (%), ángulo de rodilla (°) y apoyo en suelo según estatura y entrepierna, con superposición de moto de referencia y modo autovía `120 km/h`.
- **Comparador cara a cara:** superposición directa a la misma escala de dos motos reales y sus posturas.
- **Evaluador por uso real:** sliders de prioridad para recalcular el ranking en vivo.
- **Tabla técnica ordenable y filtrable:** adaptable a tarjetas apiladas en pantallas estrechas.
- **Diseño responsivo adaptativo:** dock inferior en móvil vertical (`< 700px`) que pasa automáticamente a rail lateral izquierdo con layout *Master-Detail* en tablet/plegable panorámico (`>= 700px`) y escritorio.

## Uso local
No requiere compilación ni dependencias externas. Puedes:
1. Abrir `index.html` directamente en cualquier navegador, o
2. Servirlo localmente con Python:
   ```powershell
   python -m http.server 8765
   ```
   y visitar `http://localhost:8765`.
