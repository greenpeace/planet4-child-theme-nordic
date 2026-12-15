const defaultConfig = require("@wordpress/scripts/config/webpack.config"); // Require default Webpack config
const dashDash = require('@greenpeace/dashdash');
const MiniCssExtractPlugin = require("mini-css-extract-plugin");
const TerserJSPlugin = require('terser-webpack-plugin');
const CssMinimizerPlugin = require("css-minimizer-webpack-plugin");
const RemovePlugin = require('remove-files-webpack-plugin');
const SpriteLoaderPlugin = require('svg-sprite-loader/plugin');
const DependencyExtractionWebpackPlugin = require('@wordpress/dependency-extraction-webpack-plugin');
const RemoveEmptyScriptsPlugin = require('webpack-remove-empty-scripts');
const webpack = require('webpack');
const path = require('path');

const mediaQueryAliases = {
  '(max-width: 576px)': 'mobile-only',
  '(min-width: 576px)': 'small-and-up',
  '(min-width: 768px)': 'medium-and-up',
  '(min-width: 992px)': 'large-and-up',
  '(min-width: 1200px)': 'x-large-and-up',
  '(min-width: 1600px)': 'xx-large-and-up',
};

module.exports = (env, argv) => {
    const isProduction = argv.mode === 'production';
    // Files to remove after build; includes all .map files only in production mode
    const filesToRemove = [ 
        'style.deps.json',
        'style.asset.php',
        'index-rtl.css',
        'style-rtl.css',
        'editorStyle-rtl.css',
        ...(isProduction ? ['\\.map$'] : []),
    ];

    return {
        ...defaultConfig,
        entry: {
            index:       './assets/src/js/index.js',
            editor:      './assets/src/js/editor/editor.js',
            s2sTracking: './assets/src/js/frontend/s2sTracking.js',
            style:       './assets/src/scss/style.scss',
            editorStyle: './assets/src/scss/editor/editor.scss',
        },
        output: {
            filename: '[name].min.js',
            path: __dirname + '/assets/build'
        },
        module: {
            rules: [
                {
                    test: /\.(sass|scss)$/,
                    use: [
                        MiniCssExtractPlugin.loader,
                        {
                            loader: 'css-loader',
                            options: {
                                url: false,
                                sourceMap: !isProduction,
                            }
                        },
                        {
                            loader: 'postcss-loader',
                            options: {
                                postcssOptions: {
                                    ident: 'postcss',
                                    plugins: [
                                        dashDash({ mediaQueryAliases, mediaQueryAtStart: false }),
                                        require.resolve('autoprefixer'),
                                    ],
                                },
                                sourceMap: !isProduction,
                            },
                        },
                        {
                            loader: 'sass-loader',
                            options: {
                                sourceMap: !isProduction,
                            }
                        }
                    ]
                },
                {
                    test: /icons\/.*\.svg$/,
                    loader: 'svg-sprite-loader',
                    options: {
                        extract: true,
                        spriteFilename: '../../images/symbol/svg/sprite.symbol.svg',
                        runtimeCompat: true
                    }
                },
            ]
        },
        plugins: [
            ...defaultConfig.plugins.filter(
                plugin => plugin.constructor.name !== 'MiniCssExtractPlugin'
            ),
            new webpack.ProvidePlugin({
                Buffer: ['buffer', 'Buffer'],
                $: 'jquery',
                jQuery: 'jquery',
            }),
            new RemoveEmptyScriptsPlugin(),
            new MiniCssExtractPlugin({
                filename: '[name].min.css',
                chunkFilename: '[id].min.css',
                ignoreOrder: false,
            }),
            new RemovePlugin({
                after: {
                    test: [{
                        folder: 'assets/build/',
                        method: (filePath) => {
                            return filesToRemove.some(item => new RegExp(item, 'm').test(filePath));
                        }
                    }]
                }
            }),
            new SpriteLoaderPlugin({
                plainSprite: true
            }),
            new DependencyExtractionWebpackPlugin(),
        ],
        optimization: {
            splitChunks: {
                cacheGroups: {
                    styles: {
                        name: 'styles',
                        test: /\.css$/,
                        chunks: 'all',
                        enforce: true,
                    },
                    default: {
                        name: 'default',
                        minChunks: 2,
                        priority: -20,
                        reuseExistingChunk: true,
                        enforce: true,
                    },
                },
            },
            minimizer: [
                new TerserJSPlugin({}),
                new CssMinimizerPlugin({
                    minimizerOptions: {
                        preset: [
                            'default',
                            {
                                discardComments: { removeAll: true },
                                sourceMap: !isProduction,
                            },
                        ],
                    },
                }),
            ],
        },
        resolve: {
            fallback: {
                buffer: require.resolve('buffer/'),
            },
            extensions: ['.js', '.scss'],
            alias: {
                jquery: 'jquery/src/jquery'
            },
        },
        devtool: isProduction ? false : 'source-map',
        stats: {
            all: true,
        },

    }
};
