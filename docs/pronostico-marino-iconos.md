# Íconos del pronóstico marítimo

Origen: OceanService cruza por hora, en America/Lima, el pronóstico meteorológico
Open-Meteo (weather_code) y el marino (wave_height). El texto de condición ya
usaba el código WMO, pero los dos bloques SVG de PronosticoMarino lo ignoraban:
sol en todas las horas salvo luna fija a las 18:00. No era una condición del mar.

Se conserva el código en HoraMarina y se solicita is_day en la misma consulta
horaria. El componente SVG compartido por tarjetas y gráfico representa:

- 0: despejado, sol/luna según is_day.
- 1–2: mayormente despejado/parcialmente nublado, sol o luna con nube.
- 3: nublado, nube sin sol, tanto de día como de noche.
- 45/48: niebla; 51–57 admitidos: llovizna; 61–67 y 80–82 admitidos: lluvia;
  71–77 y 85–86 admitidos: nieve; 95/96/97/99: tormenta.

Se usan listas explícitas de códigos admitidos, no todos los enteros intermedios.
El código 97 figura en la documentación actual del proveedor y se añade también
al texto como Tormenta intensa. Se conservan etiquetas de intensidad existentes;
el SVG agrupa por fenómeno. La noche no reemplaza una tormenta o nubosidad por
una luna despejada: se conserva el fenómeno y los colores nocturnos.

Sin is_day válido no se infiere noche por ser las 18:00 ni día por otra hora.
Para código 0 sin fase se usa el indicador desconocido; para 1–2 se conserva la
nube sin símbolo solar/lunar. Sin código admitido se muestra icono desconocido,
sin inventar condiciones, aunque haya dato marino. Los valores y horarios del
pronóstico no se alteran ni se recalculan.

wave_height representa altura significativa de olas en metros, no temperatura
ni altura de marea. Se rotula Altura de olas en tarjetas, valores del gráfico y
resumen, conservando la unidad m y los valores recibidos. La nubosidad y la altura
de olas son variables diferentes.

Fuentes primarias consultadas:
https://open-meteo.com/en/docs (weather_code, is_day y tabla WMO)
https://open-meteo.com/en/docs/marine-weather-api (wave_height y unidades)

Cambios limitados a servicio/contrato horario, componente SVG y pronóstico.
No cambian backend, fuente de datos, dependencias ni distribución de las tarjetas.
Revisión estática, sin builds, pruebas ni llamadas al pronóstico en ejecución.
